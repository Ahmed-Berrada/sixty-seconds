#include "sixty/game.hpp"

#include <algorithm>
#include <cstdlib>

namespace sixty {
namespace {
constexpr std::int32_t kUnit = 256;
constexpr Price kSpan = 2400;
constexpr Price kDepth = 40;  // the makers fill this many ticks on each side
constexpr std::int32_t kWarmup = 400;
constexpr std::int8_t kRush = 2;

constexpr Price floor_div(std::int32_t a, std::int32_t b) {
  return a >= 0 ? a / b : -((-a + b - 1) / b);
}
}  // namespace

Game::Game(std::uint64_t seed, const Params& params)
    : p_(params),
      path_rng_(seed, 1),
      maker_rng_(seed, 2),
      flow_rng_(seed, 3),
      salt_(seed * 0x9E3779B97F4A7C15ULL),
      book_(params.start_price - kSpan / 2, kSpan) {
  draw_path();
  mid2_.reserve(kSteps + 1);
  equity_.reserve(kSteps + 1);
  kept_.reserve(kSteps + 1);
  mid2_.push_back(2 * p_.start_price);
  for (int i = 0; i < kWarmup; ++i) move_makers();
  mid2_.clear();
  mid2_.push_back(2 * p_.start_price);
  equity_.push_back(0);
  kept_.push_back(0);
}

// Everything the player cannot influence is drawn first, on its own stream:
// the same seed is the same minute, whatever the player does.
void Game::draw_path() {
  const auto n = static_cast<std::size_t>(kSteps) + 200;
  value_.assign(n, 0);
  burst_.assign(n, 0);
  std::vector<std::int32_t> push(n, 0);

  const std::int32_t jumps = p_.jumps_min + path_rng_.below(p_.jumps_max - p_.jumps_min + 1);
  const std::int32_t false_alarms = path_rng_.below(p_.false_alarms + 1);
  const std::int32_t bursts = jumps + p_.rushes + false_alarms;
  std::vector<std::uint8_t> real(static_cast<std::size_t>(bursts), 1);
  for (std::int32_t i = 0; i < p_.rushes; ++i) real[static_cast<std::size_t>(i)] = 0;
  for (std::int32_t i = 0; i < false_alarms; ++i) real[static_cast<std::size_t>(p_.rushes + i)] = 2;
  for (std::int32_t i = bursts - 1; i > 0; --i)
    std::swap(real[static_cast<std::size_t>(i)], real[static_cast<std::size_t>(path_rng_.below(i + 1))]);

  // The crowds come at irregular times and last more or less long: neither a
  // stopwatch nor the last jump says when the next one is due. The last may come
  // with the bell: an end known to be quiet would be free money.
  constexpr std::int32_t kFirst = 20;
  std::vector<std::int32_t> alerts;
  std::int32_t spare = kSteps - kFirst;
  for (std::int32_t i = 0; i < bursts; ++i) {
    alerts.push_back(p_.alert_min + path_rng_.below(p_.alert_max - p_.alert_min + 1));
    spare -= alerts.back() + p_.jump_steps + p_.calm_min;
  }
  spare = std::max(0, spare);
  std::vector<std::int32_t> waits;
  for (std::int32_t i = 0; i < bursts; ++i) waits.push_back(path_rng_.below(spare + 1));
  std::sort(waits.begin(), waits.end());
  std::int32_t last = path_rng_.below(2) == 0 ? -1 : 1;
  std::int32_t busy = kFirst;
  for (std::int32_t i = 0; i < bursts; ++i) {
    const std::int32_t alert = alerts[static_cast<std::size_t>(i)];
    const std::int32_t start = busy + waits[static_cast<std::size_t>(i)];
    busy += alert + p_.jump_steps + p_.calm_min;
    const std::int32_t sign = path_rng_.below(100) < p_.trend ? last : -last;
    const std::int32_t size = p_.jump_min + path_rng_.below(p_.jump_max - p_.jump_min + 1);
    starts_.push_back(start);
    alerts_.push_back(alert);
    const std::uint8_t kind = real[static_cast<std::size_t>(i)];
    for (std::int32_t k = 0; k < alert; ++k)
      burst_[static_cast<std::size_t>(start + k)] = kind != 0 ? static_cast<std::int8_t>(sign) : kRush;
    if (kind != 1) continue;
    last = sign;
    for (std::int32_t k = 0; k < p_.jump_steps; ++k)
      push[static_cast<std::size_t>(start + alert + k)] = sign * size * kUnit / p_.jump_steps;
  }

  std::int32_t v = p_.start_price * kUnit;
  const std::int32_t low = (p_.start_price - kSpan / 2 + 200) * kUnit;
  const std::int32_t high = (p_.start_price + kSpan / 2 - 200) * kUnit;
  for (std::size_t i = 0; i < n; ++i) {
    value_[i] = v;
    v = std::clamp(v + path_rng_.bell() * p_.sigma / kUnit + push[i], low, high);
  }
}

Price Game::centre() const {
  const std::int32_t t = std::max(0, now_ - p_.maker_delay);
  return floor_div(value_[static_cast<std::size_t>(t)] + kUnit / 2, kUnit);
}

void Game::move_makers() {
  const Price c = centre();
  // Pull the quotes that the move has made too generous, and the forgotten ones.
  for (const Side side : {Side::Buy, Side::Sell}) {
    const Price dir = side == Side::Buy ? -1 : 1;
    for (Price b = book_.best_without(side, Owner::Player); b != kNoPrice && (b - c) * dir < p_.maker_gap;
         b = book_.best_without(side, Owner::Player))
      while (book_.cancel_oldest(side, b, Owner::Maker) > 0) {}
    for (Price d = kDepth + 1; d <= kDepth + 8; ++d)
      while (book_.cancel_oldest(side, c + dir * d, Owner::Maker) > 0) {}
  }
  for (std::int32_t i = 0; i < p_.refill * 2; ++i) {
    const Side side = (i % 2) == 0 ? Side::Buy : Side::Sell;
    // The smaller of two draws: the levels near the market are looked after more often.
    const Price d = p_.maker_gap + std::min(maker_rng_.below(kDepth), maker_rng_.below(kDepth));
    const Qty size = 1 + maker_rng_.below(3);
    const Price price = c + (side == Side::Buy ? -d : d);
    // A steady size per price gives the book visible walls.
    const std::uint64_t h = (static_cast<std::uint64_t>(price) + salt_) * 0xBF58476D1CE4E5B9ULL;
    const auto grain = static_cast<Qty>((h >> 40U) % 10U);
    const Qty target = 1 + std::min<Qty>(d, 6) / 2 + (grain >= 8 ? 8 : grain / 2);
    const Qty have = book_.volume_at(side, price, Owner::Maker);
    if (have < target) {
      scratch_.clear();
      book_.submit(side, price, std::min(size, target - have), Owner::Maker, true, scratch_);
      absorb(scratch_);
    } else if (have > target) {
      book_.cancel_oldest(side, price, Owner::Maker);
    }
  }
}

void Game::press(Button button) {
  if (button != Button::Empty) distance_ = button;
  else leaving_ = position_ != 0;
}

void Game::move_player() {
  // An average around the lagged instant: the prices stop shaking with every tick.
  constexpr std::int32_t kSmooth = 25;
  std::int32_t sum = 0;
  for (std::int32_t k = -kSmooth; k <= kSmooth; ++k) sum += mid2_at(std::max(0, now_ - p_.player_lag + k));
  const std::int32_t ref = floor_div(sum + kSmooth, 2 * kSmooth + 1);
  const Price w = kDistance[static_cast<std::size_t>(distance_)];
  Price bid = floor_div(ref, 2) - w;
  Price ask = floor_div(ref + 1, 2) + w;
  // The player's prices wait in the book: they never cross it.
  const Price best_ask = book_.best_without(Side::Sell, Owner::Player);
  const Price best_bid = book_.best_without(Side::Buy, Owner::Player);
  if (best_ask != kNoPrice) bid = std::min(bid, best_ask - 1);
  if (best_bid != kNoPrice) ask = std::max(ask, best_bid + 1);

  const bool buy_room = position_ < kInventoryLimit;
  const bool sell_room = position_ > -kInventoryLimit;
  // Both old prices leave before a new one enters: a new buy placed above the
  // old sell would trade with it.
  if (want_bid_ != bid || !buy_room) book_.cancel(bid_id_);
  if (want_ask_ != ask || !sell_room) book_.cancel(ask_id_);
  want_bid_ = bid;
  want_ask_ = ask;
  scratch_.clear();
  if (buy_room && now_ >= bid_ready_ && !book_.alive(bid_id_))
    bid_id_ = book_.submit(Side::Buy, bid, 1, Owner::Player, true, scratch_);
  if (sell_room && now_ >= ask_ready_ && !book_.alive(ask_id_))
    ask_id_ = book_.submit(Side::Sell, ask, 1, Owner::Player, true, scratch_);
}

void Game::take(Side side, Price limit, Qty qty, Owner owner) {
  scratch_.clear();
  book_.submit(side, limit, qty, owner, false, scratch_);
  absorb(scratch_);
}

void Game::trade_flow() {
  // Every draw happens on every step, used or not, to keep games aligned.
  const std::int32_t chance = flow_rng_.below(1000);
  const std::int32_t coin = flow_rng_.below(1000);
  const std::int32_t dice = flow_rng_.below(100);
  const std::int32_t reach = 1 + std::min(flow_rng_.below(14), flow_rng_.below(14));
  const std::int32_t informed = flow_rng_.below(1000);
  const Price c = centre();

  const std::int32_t burst = burst_[static_cast<std::size_t>(now_)];
  if (chance < (burst != 0 ? p_.burst_rate : p_.noise_rate)) {
    // Before a jump the trades lean to one side; a rush goes both ways. That is
    // all the player has to tell them apart.
    const std::int32_t buy = burst == 1 ? p_.burst_lean : burst == -1 ? 1000 - p_.burst_lean : 500;
    const Side side = coin < buy ? Side::Buy : Side::Sell;
    const Qty qty = burst != 0 ? 1 + dice % 2 : (dice < 45 ? 2 : dice < 75 ? 5 : dice < 92 ? 9 : 16);
    take(side, side == Side::Buy ? c + reach : c - reach, qty, Owner::Noise);
  }

  if (informed < p_.informed_rate) {
    const std::int32_t v = value_[static_cast<std::size_t>(now_ + p_.informed_lead)];
    const Price buy_up_to = floor_div(v, kUnit) - p_.informed_edge;
    const Price sell_down_to = floor_div(v, kUnit) + p_.informed_edge;
    const Price ask = book_.best(Side::Sell);
    const Price bid = book_.best(Side::Buy);
    if (ask != kNoPrice && ask <= buy_up_to) take(Side::Buy, buy_up_to, 3, Owner::Informed);
    else if (bid != kNoPrice && bid >= sell_down_to) take(Side::Sell, sell_down_to, 3, Owner::Informed);
  }
}

void Game::absorb(const std::vector<Trade>& trades) {
  for (const Trade& t : trades) {
    tape_.push_back({now_, t});
    mix(static_cast<std::uint64_t>(now_));
    mix(static_cast<std::uint64_t>(t.price));
    mix(static_cast<std::uint64_t>(t.qty) << 8U | static_cast<std::uint64_t>(t.taker_side) << 4U |
        static_cast<std::uint64_t>(t.maker) << 2U | static_cast<std::uint64_t>(t.taker));
    if (t.maker != Owner::Player) continue;
    const std::int32_t sign = t.taker_side == Side::Sell ? 1 : -1;
    position_ += sign * t.qty;
    cash_ -= std::int64_t{sign} * t.qty * 2 * t.price;
    fills_.push_back({now_, sign, t.price, t.qty, mid2(), t.taker == Owner::Informed});
    (sign > 0 ? bid_ready_ : ask_ready_) = now_ + p_.requote_steps;
  }
}

void Game::refresh_mid() {
  const Price b = book_.best_without(Side::Buy, Owner::Player);
  const Price a = book_.best_without(Side::Sell, Owner::Player);
  mid2_.push_back(a == kNoPrice || b == kNoPrice ? mid2() : a + b);
}

void Game::step() {
  if (done()) return;
  ++now_;
  move_makers();
  if (leaving_) leave();
  move_player();
  trade_flow();
  refresh_mid();
  equity_.push_back(equity());
  kept_.push_back(equity() - exits_);
  if (done() && position_ != 0) {
    leave();
    equity_.back() = equity();
  }
  if (done()) mix(static_cast<std::uint64_t>(cash_));
}

// Another dealer takes the whole position at once, outside the book, at a price
// known in advance: that many ticks worse than the market.
void Game::leave() {
  leaving_ = false;
  if (position_ == 0) return;
  book_.cancel(bid_id_);
  book_.cancel(ask_id_);
  const std::int32_t sign = position_ > 0 ? -1 : 1;
  const Qty qty = std::abs(position_);
  const std::int64_t cost = std::int64_t{2} * qty * p_.exit_cost;
  cash_ -= std::int64_t{sign} * qty * mid2() + cost;
  exits_ -= cost;
  position_ = 0;
  bid_ready_ = ask_ready_ = now_ + p_.rest_steps;
  fills_.push_back({now_, sign, mid2() / 2 + sign * p_.exit_cost, qty, mid2(), false, true});
  mix(static_cast<std::uint64_t>(now_));
  mix(static_cast<std::uint64_t>(mid2()));
  mix(static_cast<std::uint64_t>(qty));
}

Result Game::result() const {
  Result r;
  r.total = equity();
  r.exits = exits_;
  const std::int32_t end = mid2();
  for (const Fill& f : fills_) {
    const std::int32_t later = mid2_at(std::min(f.step + kMarkout, now_));
    const std::int64_t signed_qty = std::int64_t{f.sign} * f.qty;
    if (f.exit) {
      r.inventory += signed_qty * (end - f.mid2);
      continue;
    }
    r.spread += signed_qty * (f.mid2 - 2 * f.price);
    r.adverse += signed_qty * (later - f.mid2);
    r.inventory += signed_qty * (end - later);
  }
  return r;
}

// Paying to leave is a decision, often a good one: only the market's blows count.
std::int32_t Game::worst_start() const {
  std::int32_t worst = 0;
  std::int64_t drop = 0;
  for (std::int32_t s = 0; s + kWorstWindow <= now_; ++s) {
    const std::int64_t d = kept_[static_cast<std::size_t>(s + kWorstWindow)] - kept_[static_cast<std::size_t>(s)];
    if (d < drop) {
      drop = d;
      worst = s;
    }
  }
  return worst;
}

void Game::mix(std::uint64_t v) {
  for (int i = 0; i < 8; ++i) {
    hash_ ^= (v >> (8 * i)) & 0xFFU;
    hash_ *= 1099511628211ULL;
  }
}

}  // namespace sixty
