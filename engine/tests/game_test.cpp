#include "sixty/game.hpp"

#include <gtest/gtest.h>

#include <cstdlib>

#include "sixty/robots.hpp"

using namespace sixty;

namespace {
void fidget(Game& g, Rng& rng) {
  if (rng.below(20) == 0) g.set_quotes(rng.below(5), rng.below(2 * kMaxSkew + 1) - kMaxSkew);
}
}  // namespace

TEST(Game, TheThreePartsMakeTheTotal) {
  for (std::uint64_t seed = 1; seed <= 300; ++seed) {
    Game g(seed);
    Rng rng(seed, 77);
    while (!g.done()) {
      fidget(g, rng);
      g.step();
    }
    const Result r = g.result();
    ASSERT_EQ(r.spread + r.adverse + r.inventory, r.total) << "seed " << seed;
    ASSERT_EQ(g.position(), 0);
  }
}

TEST(Game, InventoryStaysWithinTheLimitAndTheBookNeverCrosses) {
  for (std::uint64_t seed = 1; seed <= 40; ++seed) {
    Game g(seed);
    Rng rng(seed, 78);
    while (!g.done()) {
      fidget(g, rng);
      g.step();
      ASSERT_LE(std::abs(g.position()), kInventoryLimit);
      const Price bid = g.book().best(Side::Buy);
      const Price ask = g.book().best(Side::Sell);
      ASSERT_NE(bid, kNoPrice);
      ASSERT_NE(ask, kNoPrice);
      ASSERT_LT(bid, ask);
    }
  }
}

TEST(Game, ThePlayersPricesAreRealOrders) {
  Game g(3);
  g.set_quotes(3, 0);
  for (int i = 0; i < 200; ++i) g.step();
  EXPECT_EQ(g.book().volume_at(Side::Buy, g.player_bid(), Owner::Player), 1);
  EXPECT_EQ(g.book().volume_at(Side::Sell, g.player_ask(), Owner::Player), 1);
}

// Moving both prices at once must not make the player trade with themselves:
// after a quiet second, both orders are in the book.
TEST(Game, ThePlayerNeverTakesTheirOwnPrice) {
  for (std::uint64_t seed = 1; seed <= 60; ++seed) {
    Game g(seed);
    Rng rng(seed, 79);
    while (!g.done()) {
      fidget(g, rng);
      const auto fills = g.fills().size();
      const bool quiet = g.now() > kFirstQuote && (fills == 0 || g.fills().back().step + Params{}.requote_steps + 6 < g.now());
      g.step();
      if (g.done() || !quiet || g.fills().size() != fills || std::abs(g.position()) == kInventoryLimit) continue;
      ASSERT_EQ(g.book().volume_at(Side::Buy, g.player_bid(), Owner::Player), 1) << seed << " " << g.now();
      ASSERT_EQ(g.book().volume_at(Side::Sell, g.player_ask(), Owner::Player), 1) << seed << " " << g.now();
    }
  }
}

TEST(Game, SameSeedAndSameMovesGiveTheSameGame) {
  EXPECT_EQ(play(RobotKind::Attentive, 5).fingerprint(), play(RobotKind::Attentive, 5).fingerprint());
  EXPECT_NE(play(RobotKind::Attentive, 5).fingerprint(), play(RobotKind::Attentive, 6).fingerprint());
}

TEST(Game, ThePlayerCannotChangeTheMinute) {
  const Game a = play(RobotKind::Still, 11);
  const Game b = play(RobotKind::Attentive, 11);
  for (int s = 0; s <= kSteps; ++s) ASSERT_EQ(a.true_value(s), b.true_value(s));
  EXPECT_EQ(a.burst_starts(), b.burst_starts());
}

// Buying above the market just before a jump used to beat every other plan.
TEST(Game, ThePlayerNeverPaysMoreThanTheMarket) {
  for (std::uint64_t seed = 1; seed <= 20; ++seed)
    for (const RobotKind kind : {RobotKind::Chaser, RobotKind::Masher}) {
      Game g(seed);
      Robot robot(kind, usual_habits(kind), seed);
      while (!g.done()) {
        robot.act(g);
        g.step();
        std::int32_t sum = 0;
        for (std::int32_t k = -25; k <= 25; ++k) sum += g.mid2_at(std::max(0, g.now() - 1 - Params{}.player_lag + k));
        ASSERT_LE(102 * g.player_bid(), sum + 51);
        ASSERT_GE(102 * g.player_ask(), sum - 51);
      }
    }
}

// The one thing the player reads: before a jump the trades lean its way, in a
// rush they do not.
TEST(Game, ABurstThatGoesOneWayAnnouncesAJump) {
  int right = 0;
  int bursts = 0;
  for (std::uint64_t seed = 1; seed <= 40; ++seed) {
    const Game g = play(RobotKind::Distant, seed);
    const Params p;
    for (const std::int32_t start : g.burst_starts()) {
      int net = 0;
      int count = 0;
      for (const Tape& t : g.tape()) {
        if (t.step <= start || t.step > start + 70 || t.trade.taker != Owner::Noise) continue;
        net += t.trade.taker_side == Side::Buy ? 1 : -1;
        ++count;
      }
      const std::int32_t move = g.true_value(start + p.alert_steps + p.jump_steps) - g.true_value(start);
      const bool jumped = std::abs(move) > 256 * p.jump_min / 2;
      const bool one_way = 100 * std::abs(net) >= 45 * count;
      ++bursts;
      if (one_way == jumped && (!jumped || (net > 0) == (move > 0))) ++right;
    }
  }
  EXPECT_GE(right * 100, bursts * 92) << right << " of " << bursts;
}
