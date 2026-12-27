#include "sixty/book.hpp"

#include <algorithm>
#include <stdexcept>

namespace sixty {
namespace {
// An id is a pool slot plus a generation, so that an id kept after its order
// has gone can never reach the order that reuses the slot.
constexpr std::uint32_t kSlotBits = 16;
constexpr std::uint32_t kSlotMask = (1U << kSlotBits) - 1U;
}  // namespace

Book::Book(Price base, Price span)
    : base_(base),
      span_(span),
      bids_(static_cast<std::size_t>(span)),
      asks_(static_cast<std::size_t>(span)),
      best_bid_(base - 1),
      best_ask_(base + span) {
  pool_.reserve(4096);
}

Book::Level& Book::level(Side s, Price p) {
  return (s == Side::Buy ? bids_ : asks_)[static_cast<std::size_t>(p - base_)];
}
const Book::Level& Book::level(Side s, Price p) const {
  return (s == Side::Buy ? bids_ : asks_)[static_cast<std::size_t>(p - base_)];
}

void Book::settle_best(Side s) {
  if (s == Side::Buy) {
    while (best_bid_ >= base_ && level(s, best_bid_).volume == 0) --best_bid_;
  } else {
    while (best_ask_ < base_ + span_ && level(s, best_ask_).volume == 0) ++best_ask_;
  }
}

void Book::unlink(std::uint32_t slot) {
  Order& o = pool_[slot];
  Level& l = level(o.side, o.price);
  if (o.prev != kNoOrder) pool_[o.prev].next = o.next; else l.head = o.next;
  if (o.next != kNoOrder) pool_[o.next].prev = o.prev; else l.tail = o.prev;
  l.volume -= o.qty;
  o.live = false;
  ++o.generation;
  free_.push_back(slot);
}

OrderId Book::submit(Side side, Price limit, Qty qty, Owner owner, bool rest, std::vector<Trade>& out) {
  if (qty <= 0) throw std::invalid_argument("quantity must be positive");
  if (!contains(limit)) throw std::out_of_range("price outside the book");

  const Side other = opposite(side);
  while (qty > 0) {
    const Price p = best(other);
    if (p == kNoPrice || (side == Side::Buy ? p > limit : p < limit)) break;
    Level& l = level(other, p);
    const std::uint32_t slot = l.head;
    Order& resting = pool_[slot];
    const Qty done = std::min(qty, resting.qty);
    out.push_back({p, done, side, resting.owner, owner});
    qty -= done;
    if (done == resting.qty) {
      unlink(slot);
      settle_best(other);
    } else {
      resting.qty -= done;
      l.volume -= done;  // the depth must follow a partial fill
    }
  }
  if (qty == 0 || !rest) return kNoOrder;

  std::uint32_t slot;
  if (free_.empty()) {
    slot = static_cast<std::uint32_t>(pool_.size());
    if (slot >= kSlotMask) throw std::length_error("too many resting orders");
    pool_.push_back({});
  } else {
    slot = free_.back();
    free_.pop_back();
  }
  Level& l = level(side, limit);
  Order& o = pool_[slot];
  o = {limit, qty, l.tail, kNoOrder, o.generation, side, owner, true};
  if (l.tail != kNoOrder) pool_[l.tail].next = slot; else l.head = slot;
  l.tail = slot;
  l.volume += qty;
  if (side == Side::Buy) best_bid_ = std::max(best_bid_, limit);
  else best_ask_ = std::min(best_ask_, limit);
  return (static_cast<std::uint32_t>(o.generation) << kSlotBits) | slot;
}

bool Book::alive(OrderId id) const {
  const std::uint32_t slot = id & kSlotMask;
  return id != kNoOrder && slot < pool_.size() && pool_[slot].live && pool_[slot].generation == (id >> kSlotBits);
}

Qty Book::remaining(OrderId id) const { return alive(id) ? pool_[id & kSlotMask].qty : 0; }

bool Book::cancel(OrderId id) {
  if (!alive(id)) return false;
  const std::uint32_t slot = id & kSlotMask;
  const Side side = pool_[slot].side;
  unlink(slot);
  settle_best(side);
  return true;
}

Qty Book::cancel_oldest(Side side, Price price, Owner owner) {
  if (!contains(price)) return 0;
  for (std::uint32_t s = level(side, price).head; s != kNoOrder; s = pool_[s].next) {
    if (pool_[s].owner != owner) continue;
    const Qty q = pool_[s].qty;
    unlink(s);
    settle_best(side);
    return q;
  }
  return 0;
}

Qty Book::volume_at(Side side, Price price) const { return contains(price) ? level(side, price).volume : 0; }

Qty Book::volume_at(Side side, Price price, Owner owner) const {
  if (!contains(price)) return 0;
  Qty v = 0;
  for (std::uint32_t s = level(side, price).head; s != kNoOrder; s = pool_[s].next)
    if (pool_[s].owner == owner) v += pool_[s].qty;
  return v;
}

Price Book::best(Side side) const {
  if (side == Side::Buy) return best_bid_ >= base_ ? best_bid_ : kNoPrice;
  return best_ask_ < base_ + span_ ? best_ask_ : kNoPrice;
}

Price Book::best_without(Side side, Owner owner) const {
  const Price step = side == Side::Buy ? -1 : 1;
  for (Price p = side == Side::Buy ? best_bid_ : best_ask_; contains(p); p += step)
    if (level(side, p).volume > volume_at(side, p, owner)) return p;
  return kNoPrice;
}

}  // namespace sixty
