#include "sixty/book.hpp"

#include <gtest/gtest.h>

#include <algorithm>
#include <list>

#include "sixty/rng.hpp"

using namespace sixty;

TEST(Book, DepthFollowsAPartialFill) {
  Book b(0, 200);
  std::vector<Trade> t;
  b.submit(Side::Sell, 100, 15, Owner::Maker, true, t);
  b.submit(Side::Buy, 100, 10, Owner::Noise, false, t);
  EXPECT_EQ(b.volume_at(Side::Sell, 100), 5);
}

TEST(Book, PriceThenTime) {
  Book b(0, 200);
  std::vector<Trade> t;
  b.submit(Side::Sell, 101, 1, Owner::Maker, true, t);
  b.submit(Side::Sell, 100, 1, Owner::Player, true, t);
  b.submit(Side::Sell, 100, 1, Owner::Maker, true, t);
  b.submit(Side::Buy, 101, 3, Owner::Noise, false, t);
  ASSERT_EQ(t.size(), 3U);
  EXPECT_EQ(t[0].price, 100);
  EXPECT_EQ(t[0].maker, Owner::Player);
  EXPECT_EQ(t[1].maker, Owner::Maker);
  EXPECT_EQ(t[2].price, 101);
  EXPECT_EQ(b.best(Side::Sell), kNoPrice);
}

TEST(Book, AnOldIdNeverReachesTheOrderThatReusesItsSlot) {
  Book b(0, 200);
  std::vector<Trade> t;
  const OrderId old = b.submit(Side::Buy, 50, 1, Owner::Player, true, t);
  EXPECT_TRUE(b.cancel(old));
  const OrderId fresh = b.submit(Side::Buy, 60, 1, Owner::Maker, true, t);
  EXPECT_NE(old, fresh);
  EXPECT_FALSE(b.cancel(old));
  EXPECT_TRUE(b.alive(fresh));
  EXPECT_EQ(b.best(Side::Buy), 60);
}

TEST(Book, RefusesNonsense) {
  Book b(0, 200);
  std::vector<Trade> t;
  EXPECT_THROW(b.submit(Side::Buy, 50, 0, Owner::Player, true, t), std::invalid_argument);
  EXPECT_THROW(b.submit(Side::Buy, 200, 1, Owner::Player, true, t), std::out_of_range);
}

namespace {
// Slow and easy to check by eye: it is the referee.
struct NaiveBook {
  struct Order { OrderId id; Side side; Price price; Qty qty; Owner owner; };
  std::list<Order> orders;

  std::list<Order>::iterator best(Side side) {
    auto found = orders.end();
    for (auto it = orders.begin(); it != orders.end(); ++it) {
      if (it->side != side) continue;
      if (found == orders.end() || (side == Side::Buy ? it->price > found->price : it->price < found->price)) found = it;
    }
    return found;
  }
  Qty submit(Side side, Price limit, Qty qty, Owner owner, std::vector<Trade>& out) {
    while (qty > 0) {
      const auto it = best(opposite(side));
      if (it == orders.end() || (side == Side::Buy ? it->price > limit : it->price < limit)) break;
      const Qty done = std::min(qty, it->qty);
      out.push_back({it->price, done, side, it->owner, owner});
      qty -= done;
      it->qty -= done;
      if (it->qty == 0) orders.erase(it);
    }
    return qty;
  }
  Qty volume(Side side, Price price) const {
    Qty v = 0;
    for (const auto& o : orders) if (o.side == side && o.price == price) v += o.qty;
    return v;
  }
};
}  // namespace

class AgainstTheReferee : public testing::TestWithParam<int> {};

TEST_P(AgainstTheReferee, SameTradesAndSameDepth) {
  Rng rng(static_cast<std::uint64_t>(GetParam()), 9);
  constexpr Price kSpan = 24;
  Book book(100, kSpan);
  NaiveBook naive;
  std::vector<OrderId> ids;
  for (int i = 0; i < 4000; ++i) {
    if (rng.below(10) < 3 && !ids.empty()) {
      const OrderId id = ids[static_cast<std::size_t>(rng.below(static_cast<std::int32_t>(ids.size())))];
      const auto it = std::find_if(naive.orders.begin(), naive.orders.end(), [&](const auto& o) { return o.id == id; });
      ASSERT_EQ(book.remaining(id), it == naive.orders.end() ? 0 : it->qty);
      ASSERT_EQ(book.cancel(id), it != naive.orders.end());
      if (it != naive.orders.end()) naive.orders.erase(it);
    } else {
      const Side side = rng.below(2) == 0 ? Side::Buy : Side::Sell;
      const Price price = 100 + rng.below(kSpan);
      const Qty qty = 1 + rng.below(9);
      const bool rest = rng.below(5) > 0;
      std::vector<Trade> a;
      std::vector<Trade> b;
      const OrderId id = book.submit(side, price, qty, Owner::Maker, rest, a);
      const Qty left = naive.submit(side, price, qty, Owner::Maker, b);
      ASSERT_EQ(a.size(), b.size());
      for (std::size_t k = 0; k < a.size(); ++k) {
        ASSERT_EQ(a[k].price, b[k].price);
        ASSERT_EQ(a[k].qty, b[k].qty);
      }
      ASSERT_EQ(id != kNoOrder, left > 0 && rest);
      if (id != kNoOrder) {
        naive.orders.push_back({id, side, price, left, Owner::Maker});
        ids.push_back(id);
      }
    }
    for (Price p = 100; p < 100 + kSpan; ++p) {
      ASSERT_EQ(book.volume_at(Side::Buy, p), naive.volume(Side::Buy, p));
      ASSERT_EQ(book.volume_at(Side::Sell, p), naive.volume(Side::Sell, p));
    }
    const auto best = naive.best(Side::Buy);
    ASSERT_EQ(book.best(Side::Buy), best == naive.orders.end() ? kNoPrice : best->price);
  }
}
INSTANTIATE_TEST_SUITE_P(Seeds, AgainstTheReferee, testing::Range(1, 21));
