// A small C surface for the page. The page only ever sees what a player may
// see: nothing here gives access to the true value or to the coming jumps.
#include <emscripten/emscripten.h>

#include <array>
#include <memory>

#include "sixty/robots.hpp"

using namespace sixty;

namespace {
constexpr std::int32_t kWindow = 81;  // price levels sent for the depth
struct Session {
  Game game;
  std::unique_ptr<Robot> robot;
  std::size_t tape_read = 0;
  std::array<std::int32_t, 16> state{};
  std::array<std::int32_t, 2 * kWindow + 1> depth{};
  std::vector<std::int32_t> trades;
  explicit Session(std::uint64_t seed) : game(seed) {}
};
std::int32_t amount(std::int64_t v) { return static_cast<std::int32_t>(v); }
}  // namespace

extern "C" {

EMSCRIPTEN_KEEPALIVE int rules_version() { return kRulesVersion; }

// robot < 0: a person plays.
EMSCRIPTEN_KEEPALIVE Session* session_new(std::uint32_t seed, int robot) {
  auto* s = new Session(seed);
  if (robot >= 0 && robot < static_cast<int>(RobotKind::Count))
    s->robot = std::make_unique<Robot>(static_cast<RobotKind>(robot));
  return s;
}
EMSCRIPTEN_KEEPALIVE void session_free(Session* s) { delete s; }

EMSCRIPTEN_KEEPALIVE void session_quotes(Session* s, int width, int skew) { s->game.set_quotes(width, skew); }

EMSCRIPTEN_KEEPALIVE void session_step(Session* s, int steps) {
  for (int i = 0; i < steps && !s->game.done(); ++i) {
    if (s->robot) s->robot->act(s->game);
    s->game.step();
  }
}

// now, mid*2, bid, ask, position, equity, width, skew, done, fills,
// spread, adverse, inventory, worst window, fingerprint (2 words)
EMSCRIPTEN_KEEPALIVE const std::int32_t* session_state(Session* s) {
  const Game& g = s->game;
  const Result r = g.done() ? g.result() : Result{};
  const std::uint64_t h = g.fingerprint();
  s->state = {g.now(), g.mid2(), g.player_bid(), g.player_ask(), g.position(), amount(g.equity()),
              g.width_index(), g.skew(), g.done() ? 1 : 0, static_cast<std::int32_t>(g.fills().size()),
              amount(r.spread), amount(r.adverse), amount(r.inventory), g.done() ? g.worst_start() : 0,
              static_cast<std::int32_t>(h & 0xFFFFFFFFU), static_cast<std::int32_t>(h >> 32U)};
  return s->state.data();
}

// First price, then the bid volumes, then the ask volumes, without the player.
EMSCRIPTEN_KEEPALIVE const std::int32_t* session_depth(Session* s) {
  const Price from = s->game.mid2() / 2 - kWindow / 2;
  s->depth[0] = from;
  for (std::int32_t i = 0; i < kWindow; ++i) {
    s->depth[static_cast<std::size_t>(1 + i)] = s->game.book().volume_at(Side::Buy, from + i, Owner::Maker);
    s->depth[static_cast<std::size_t>(1 + kWindow + i)] = s->game.book().volume_at(Side::Sell, from + i, Owner::Maker);
  }
  return s->depth.data();
}

// Count, then for each new trade: step, price, quantity, side taken
// (+1 bought, -1 sold), 1 when the player was on the other side.
EMSCRIPTEN_KEEPALIVE const std::int32_t* session_trades(Session* s) {
  s->trades.assign(1, 0);
  const auto& tape = s->game.tape();
  for (; s->tape_read < tape.size(); ++s->tape_read) {
    const Tape& t = tape[s->tape_read];
    s->trades.insert(s->trades.end(), {t.step, t.trade.price, t.trade.qty, t.trade.taker_side == Side::Buy ? 1 : -1,
                                       t.trade.maker == Owner::Player ? 1 : 0});
    ++s->trades[0];
  }
  return s->trades.data();
}
}
