#pragma once
#include <cstdint>
#include <vector>

namespace sixty {

using Price = std::int32_t;  // in ticks
using Qty = std::int32_t;    // in lots
using OrderId = std::uint32_t;

inline constexpr OrderId kNoOrder = 0xFFFFFFFFU;
inline constexpr Price kNoPrice = -1;

enum class Side : std::uint8_t { Buy, Sell };
enum class Owner : std::uint8_t { Maker, Noise, Informed, Player };

constexpr Side opposite(Side s) { return s == Side::Buy ? Side::Sell : Side::Buy; }

struct Trade {
  Price price;
  Qty qty;
  Side taker_side;
  Owner maker;
  Owner taker;
};

// Limit order book, price then time priority. Prices live in [base, base + span).
class Book {
 public:
  Book(Price base, Price span);

  // Matches against the other side, then rests what is left if `rest` is true.
  // Returns the id of the resting order, or kNoOrder.
  OrderId submit(Side side, Price limit, Qty qty, Owner owner, bool rest, std::vector<Trade>& out);
  bool cancel(OrderId id);

  // Cancels the oldest order of `owner` at this price. Returns the quantity removed.
  Qty cancel_oldest(Side side, Price price, Owner owner);

  [[nodiscard]] bool alive(OrderId id) const;
  [[nodiscard]] Qty remaining(OrderId id) const;
  [[nodiscard]] Qty volume_at(Side side, Price price) const;
  [[nodiscard]] Qty volume_at(Side side, Price price, Owner owner) const;
  [[nodiscard]] Price best(Side side) const;               // kNoPrice when empty
  [[nodiscard]] Price best_without(Side side, Owner owner) const;
  [[nodiscard]] bool contains(Price p) const { return p >= base_ && p < base_ + span_; }

 private:
  struct Order {
    Price price;
    Qty qty;
    std::uint32_t prev;
    std::uint32_t next;
    std::uint16_t generation;
    Side side;
    Owner owner;
    bool live;
  };
  struct Level {
    std::uint32_t head = kNoOrder;
    std::uint32_t tail = kNoOrder;
    Qty volume = 0;
  };

  [[nodiscard]] Level& level(Side s, Price p);
  [[nodiscard]] const Level& level(Side s, Price p) const;
  void unlink(std::uint32_t slot);
  void settle_best(Side s);

  Price base_;
  Price span_;
  std::vector<Level> bids_;
  std::vector<Level> asks_;
  std::vector<Order> pool_;
  std::vector<std::uint32_t> free_;
  Price best_bid_;
  Price best_ask_;
};

}  // namespace sixty
