#include "sixty/robots.hpp"

#include <cstdlib>

namespace sixty {
namespace {
constexpr std::size_t kCrowdTrades = 8;  // that many moments with a trade ...
constexpr std::int32_t kWindow = 25;     // ... within 0.25 s make a crowd
constexpr std::int32_t kRead = 40;       // its direction is read over 0.4 s
constexpr std::int32_t kOneWay = 60;     // in %, by how much one side must lead
}  // namespace

Habits usual_habits(RobotKind kind) {
  if (kind == RobotKind::Slow) return {.reaction = 75, .pause = 40, .stay = 150};
  if (kind == RobotKind::Master) return {.reaction = 40, .pause = 10, .stay = 125};
  return {};
}

Robot::Crowd Robot::watch(const Game& game) {
  const std::int32_t seen = game.now() - h_.reaction;
  const auto& tape = game.tape();
  for (; next_ < tape.size() && tape[next_].step <= seen; ++next_)
    if (hits_.empty() || hits_.back().step != tape[next_].step)
      hits_.push_back({tape[next_].step, tape[next_].trade.taker_side == Side::Buy ? 1 : -1});
  if (hits_.size() < kCrowdTrades || hits_[hits_.size() - kCrowdTrades].step <= seen - kWindow) return Crowd::None;
  std::int32_t net = 0;
  std::int32_t count = 0;
  for (auto it = hits_.rbegin(); it != hits_.rend() && it->step > seen - kRead; ++it, ++count) net += it->side;
  return 100 * std::abs(net) < kOneWay * count ? Crowd::BothWays : net > 0 ? Crowd::Buying : Crowd::Selling;
}

// The stock as it was one reaction ago.
Qty Robot::known_position(const Game& game) const {
  Qty position = game.position();
  const auto& fills = game.fills();
  for (auto it = fills.rbegin(); it != fills.rend() && it->step > game.now() - h_.reaction; ++it) position -= it->sign * it->qty;
  return position;
}

void Robot::act(Game& game) {
  if (kind_ == RobotKind::Still) return;
  if (kind_ == RobotKind::Masher) {
    if (game.now() % 40 == 0) game.press(static_cast<Button>(rng_.below(static_cast<std::int32_t>(Button::Count))));
    return;
  }
  const Crowd crowd = watch(game);
  const Qty stock = known_position(game);
  // A crowd that buys announces a rise: it hurts whoever has shares to buy back.
  const bool one_way = crowd == Crowd::Buying || crowd == Crowd::Selling;
  const bool against = (crowd == Crowd::Buying && stock < 0) || (crowd == Crowd::Selling && stock > 0);
  const bool reads = kind_ == RobotKind::Slow || kind_ == RobotKind::Rival || kind_ == RobotKind::Master || kind_ == RobotKind::Contrary;
  if ((reads && one_way) || (kind_ == RobotKind::Wary && crowd != Crowd::None)) away_until_ = game.now() + h_.stay;
  if (game.now() < idle_until_) return;

  const bool away = game.now() < away_until_;
  Button want = Button::Normal;
  if (kind_ == RobotKind::Far) want = Button::Far;
  else if (away) want = kind_ == RobotKind::Contrary ? Button::Near : Button::Far;
  else if (kind_ == RobotKind::Near || kind_ == RobotKind::Keeper || (kind_ == RobotKind::Master && crowd == Crowd::BothWays)) want = Button::Near;
  // One press at a time: the distance first, then the stock.
  if (want == game.distance()) {
    const bool leave = kind_ == RobotKind::Keeper ? stock != 0 : (kind_ == RobotKind::Rival || kind_ == RobotKind::Master) && against;
    if (!leave || game.position() == 0) return;
    want = Button::Empty;
  }
  game.press(want);
  idle_until_ = game.now() + h_.pause;
}

Game play(RobotKind kind, std::uint64_t seed, const Params& params, const Habits& habits) {
  Game game(seed, params);
  Robot robot(kind, habits, seed);
  while (!game.done()) {
    robot.act(game);
    game.step();
  }
  return game;
}

Game play(RobotKind kind, std::uint64_t seed) { return play(kind, seed, {}, usual_habits(kind)); }

Game play(const Trick& trick, std::uint64_t seed, const Params& params) {
  Game game(seed, params);
  bool stopped = false;
  bool was_here = false;
  std::int32_t hidden_until = 0;
  std::vector<Qty> stock;
  std::int32_t jumped = 0;
  std::int32_t jumps = 0;
  while (!game.done()) {
    if (trick.stop_at > 0 && !stopped && game.equity() >= 2 * trick.stop_at) {
      stopped = true;
      game.press(Button::Empty);
    }
    // Ten ticks in 0.3 s, seen half a second later: the price jumped.
    constexpr std::int32_t kSee = 50;
    constexpr std::int32_t kOver = 30;
    const std::int32_t seen = game.now() - kSee;
    if (seen >= kOver && std::abs(game.mid2_at(seen) - game.mid2_at(seen - kOver)) >= 20) {
      if (jumped == 0 || game.now() - jumped > 40) ++jumps;
      jumped = game.now();
    }
    stock.push_back(game.position());
    if (trick.shy > 0 && seen >= 0 && std::abs(stock[static_cast<std::size_t>(seen)]) >= trick.shy && game.now() >= hidden_until)
      hidden_until = game.now() + 200;
    const bool here = !stopped && game.now() >= trick.from && game.now() >= hidden_until && (trick.period == 0 || game.now() % trick.period < trick.open) &&
                      (trick.after == 0 || (trick.count > 0 && jumps >= trick.count) || game.now() - jumped < trick.after + (jumped == 0 ? 250 : 0));
    if (trick.after > 0 && was_here && !here) game.press(Button::Empty);
    was_here = here;
    game.press(here ? trick.distance : Button::Far);
    if (trick.threshold > 0 && game.now() % trick.every == 0 && std::abs(game.position()) >= trick.threshold) game.press(Button::Empty);
    game.step();
  }
  return game;
}

}  // namespace sixty
