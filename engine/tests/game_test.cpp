#include "sixty/game.hpp"

#include <gtest/gtest.h>

#include <cstdlib>

#include "sixty/robots.hpp"

using namespace sixty;

namespace {
void fidget(Game& g, Rng& rng) {
  if (rng.below(20) == 0) g.press(static_cast<Button>(rng.below(static_cast<std::int32_t>(Button::Count))));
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
    ASSERT_EQ(r.spread + r.adverse + r.inventory + r.exits, r.total) << "seed " << seed;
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
  g.press(Button::Near);
  for (int i = 0; i < kFirstQuote + 1; ++i) g.step();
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
      const bool quiet = g.now() > kFirstQuote && (fills == 0 || g.fills().back().step + std::max(Params{}.requote_steps, Params{}.rest_steps) + 6 < g.now());
      g.step();
      if (g.done() || !quiet || g.fills().size() != fills || std::abs(g.position()) == kInventoryLimit) continue;
      ASSERT_EQ(g.book().volume_at(Side::Buy, g.player_bid(), Owner::Player), 1) << seed << " " << g.now();
      ASSERT_EQ(g.book().volume_at(Side::Sell, g.player_ask(), Owner::Player), 1) << seed << " " << g.now();
    }
  }
}

TEST(Game, SameSeedAndSameMovesGiveTheSameGame) {
  EXPECT_EQ(play(RobotKind::Rival, 5).fingerprint(), play(RobotKind::Rival, 5).fingerprint());
  EXPECT_NE(play(RobotKind::Rival, 5).fingerprint(), play(RobotKind::Rival, 6).fingerprint());
}

TEST(Game, ThePlayerCannotChangeTheMinute) {
  const Game a = play(RobotKind::Still, 11);
  const Game b = play(RobotKind::Rival, 11);
  for (int s = 0; s <= kSteps; ++s) ASSERT_EQ(a.true_value(s), b.true_value(s));
  EXPECT_EQ(a.burst_starts(), b.burst_starts());
}

// Buying above the market just before a jump used to beat every other plan.
TEST(Game, ThePlayerNeverPaysMoreThanTheMarket) {
  for (std::uint64_t seed = 1; seed <= 20; ++seed)
    for (const RobotKind kind : {RobotKind::Contrary, RobotKind::Masher}) {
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
TEST(Game, ABurstThatGoesOneWayAnnouncesAJumpSixTimesOutOfSeven) {
  int alarms = 0;
  int jumps = 0;
  int right = 0;
  int bursts = 0;
  for (std::uint64_t seed = 1; seed <= 200; ++seed) {
    const Game g = play(RobotKind::Far, seed);
    const Params p;
    for (std::size_t i = 0; i < g.burst_starts().size(); ++i) {
      const std::int32_t start = g.burst_starts()[i];
      int net = 0;
      int count = 0;
      for (const Tape& t : g.tape()) {
        if (t.step <= start || t.step > start + 70 || t.trade.taker != Owner::Noise) continue;
        net += t.trade.taker_side == Side::Buy ? 1 : -1;
        ++count;
      }
      const std::int32_t move = g.true_value(start + g.burst_lengths()[i] + p.jump_steps) - g.true_value(start);
      const bool jumped = std::abs(move) > 256 * p.jump_min / 2;
      const bool one_way = 100 * std::abs(net) >= 45 * count;
      ++bursts;
      if (one_way && jumped) ++jumps;
      if (one_way && !jumped) ++alarms;
      else if (one_way == jumped && (!jumped || (net > 0) == (move > 0))) ++right;
    }
  }
  EXPECT_NEAR(7.0 * jumps / (jumps + alarms), 6.0, 0.15) << jumps << " and " << alarms;
  EXPECT_GE(right * 100, (bursts - alarms) * 92) << right << " of " << bursts;
}

TEST(Game, EmptyClosesThePositionAtOnceAndCosts) {
  int emptied = 0;
  for (std::uint64_t seed = 1; seed <= 60; ++seed) {
    Game g(seed);
    g.press(Button::Empty);  // nothing to empty
    g.step();
    EXPECT_TRUE(g.fills().empty());
    while (!g.done() && std::abs(g.position()) < 3) g.step();
    if (g.done()) continue;
    g.press(Button::Far);  // nobody else trades with the player meanwhile
    for (int i = 0; i < 5; ++i) g.step();
    const Qty held = g.position();
    if (held == 0) continue;
    const std::size_t before = g.fills().size();
    g.press(Button::Empty);
    g.step();
    EXPECT_EQ(g.position(), 0);
    EXPECT_EQ(g.distance(), Button::Far);
    Qty left = held;
    for (std::size_t i = before; i < g.fills().size(); ++i) {
      const Fill& f = g.fills()[i];
      EXPECT_TRUE(f.exit);
      left += f.sign * f.qty;
    }
    EXPECT_EQ(left, 0);
    EXPECT_EQ(g.exits(), -20 * std::abs(held)) << "10 euros per hundred shares, no more and no less";
    g.run_to_end();
    EXPECT_LT(g.result().exits, 0);
    ++emptied;
  }
  EXPECT_GT(emptied, 50);
}

TEST(Game, FarAwayNobodyTrades) {
  for (std::uint64_t seed = 1; seed <= 60; ++seed) EXPECT_TRUE(play(RobotKind::Far, seed).fills().size() <= 2) << seed;
}
