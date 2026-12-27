#include "sixty/game.hpp"

#include <gtest/gtest.h>

#include <cstdlib>

#include "sixty/robots.hpp"

using namespace sixty;

namespace {
void fidget(Game& g, Rng& rng) {
  if (rng.below(20) == 0) g.set_quotes(rng.below(10), rng.below(25) - 12);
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
  g.set_quotes(6, 0);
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
      const bool quiet = g.now() > kFirstQuote && (fills == 0 || g.fills().back().step + 20 < g.now());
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
  EXPECT_EQ(a.alert_starts(), b.alert_starts());
}
