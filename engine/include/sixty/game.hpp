#pragma once
#include <array>
#include <cstdint>
#include <vector>

#include "sixty/book.hpp"
#include "sixty/rng.hpp"

namespace sixty {

// Bump when a rule or a number below changes: a challenge link carries it.
inline constexpr std::int32_t kRulesVersion = 4;

inline constexpr std::int32_t kSteps = 6000;  // one step = 10 ms of play
inline constexpr std::int32_t kInventoryLimit = 5;
inline constexpr std::int32_t kFirstQuote = 50;  // the player's prices enter the book after half a second
inline constexpr std::int32_t kMarkout = 100;  // adverse selection is read 1 s after the fill
inline constexpr std::int32_t kWorstWindow = 200;

// The player has four buttons. Exactly one of the first three is on: it sets the
// distance between the player's prices and the market. The last one sells the
// whole position to another dealer at once (or buys it back), a few ticks worse
// than the market: the player pays to stop taking a risk.
enum class Button : std::int32_t { Near, Normal, Far, Empty, Count };
inline constexpr std::array<Price, 3> kDistance{2, 3, 24};  // ticks, for the first three

struct Params {
  Price start_price = 8740;
  std::int32_t sigma = 10;         // move of the true value per step, in 1/256 tick
  std::int32_t jumps_min = 5;       // how many jumps in the minute: counting them must teach nothing
  std::int32_t jumps_max = 7;
  std::int32_t rushes = 4;          // bursts of ordinary customers, on both sides: good business
  std::int32_t false_alarms = 2;    // crowds that go one way and announce nothing: from none to that many
  std::int32_t trend = 50;          // chances out of 100 that a move goes the way of the last one
  Price jump_min = 15;
  Price jump_max = 27;
  std::int32_t jump_steps = 25;
  std::int32_t alert_min = 230;     // how long a crowd lasts before the jump
  std::int32_t alert_max = 350;
  std::int32_t calm_min = 0;        // the least time between a jump and the next crowd
  Price exit_cost = 10;              // ticks lost per lot when the player empties the stock
  Price maker_gap = 1;              // the closest the other makers come to the true value
  std::int32_t maker_delay = 5;     // how late the other makers see the true value
  std::int32_t informed_lead = 10;  // how early the informed traders see it
  std::int32_t informed_edge = 3;   // ticks they want before trading
  std::int32_t informed_rate = 580; // chances out of 1000 per step
  std::int32_t noise_rate = 185;
  std::int32_t burst_rate = 720;
  std::int32_t burst_lean = 1000;    // before a jump, chances out of 1000 that a trade goes its way
  std::int32_t refill = 3;          // book adjustments per step
  std::int32_t player_lag = 26;     // the player's prices follow the market this late
  std::int32_t requote_steps = 60;  // pause after a fill: time for a person to react
  std::int32_t rest_steps = 100;    // pause after emptying the stock
};

struct Fill {
  std::int32_t step;
  std::int32_t sign;  // +1 the player bought, -1 the player sold
  Price price;
  Qty qty;
  std::int32_t mid2;  // twice the market mid just before the trade
  bool informed;
  bool exit = false;  // the player closed the position, and paid for it
};

struct Tape {
  std::int32_t step;
  Trade trade;
};

// All amounts are in half ticks times lots, so every sum is exact.
struct Result {
  std::int64_t total = 0;
  std::int64_t spread = 0;
  std::int64_t adverse = 0;
  std::int64_t inventory = 0;
  std::int64_t exits = 0;  // paid to close positions
};

class Game {
 public:
  explicit Game(std::uint64_t seed, const Params& params = {});

  // The only thing a player controls. Emptying an empty stock does nothing.
  void press(Button button);
  void step();
  void run_to_end() { while (!done()) step(); }

  [[nodiscard]] bool done() const { return now_ >= kSteps; }
  [[nodiscard]] std::int32_t now() const { return now_; }
  [[nodiscard]] Qty position() const { return position_; }
  [[nodiscard]] std::int64_t equity() const { return cash_ + std::int64_t{position_} * mid2(); }
  [[nodiscard]] std::int32_t mid2() const { return mid2_.back(); }
  [[nodiscard]] std::int32_t mid2_at(std::int32_t step) const { return mid2_[static_cast<std::size_t>(step)]; }
  [[nodiscard]] Button distance() const { return distance_; }
  [[nodiscard]] Price player_bid() const { return want_bid_; }
  [[nodiscard]] Price player_ask() const { return want_ask_; }
  [[nodiscard]] const Book& book() const { return book_; }
  [[nodiscard]] const std::vector<Tape>& tape() const { return tape_; }
  [[nodiscard]] const std::vector<Fill>& fills() const { return fills_; }
  [[nodiscard]] std::uint64_t fingerprint() const { return hash_; }
  [[nodiscard]] std::int64_t exits() const { return exits_; }
  [[nodiscard]] Result result() const;
  [[nodiscard]] std::int32_t worst_start() const;

  // Hidden from the player; for the tests and the study only.
  [[nodiscard]] std::int32_t true_value(std::int32_t step) const { return value_[static_cast<std::size_t>(step)]; }
  [[nodiscard]] const std::vector<std::int32_t>& burst_starts() const { return starts_; }
  [[nodiscard]] const std::vector<std::int32_t>& burst_lengths() const { return alerts_; }

 private:
  void draw_path();
  void move_makers();
  void move_player();
  void trade_flow();
  void leave();
  void take(Side side, Price limit, Qty qty, Owner owner);
  void absorb(const std::vector<Trade>& trades);
  void refresh_mid();
  [[nodiscard]] Price centre() const;
  void mix(std::uint64_t v);

  Params p_;
  Rng path_rng_;
  Rng maker_rng_;
  Rng flow_rng_;
  std::uint64_t salt_;
  Book book_;
  std::vector<std::int32_t> value_;       // true value, 1/256 tick
  std::vector<std::int8_t> burst_;        // per step: 0 calm, -1 or +1 before a jump, kRush
  std::vector<std::int32_t> starts_;
  std::vector<std::int32_t> alerts_;
  std::vector<std::int32_t> mid2_;
  std::vector<std::int64_t> equity_;
  std::vector<std::int64_t> kept_;  // the same without what the exits cost
  std::vector<Tape> tape_;
  std::vector<Fill> fills_;
  std::vector<Trade> scratch_;
  std::int32_t now_ = 0;
  Button distance_ = Button::Normal;
  bool leaving_ = false;
  OrderId bid_id_ = kNoOrder;
  OrderId ask_id_ = kNoOrder;
  Price want_bid_ = kNoPrice;
  Price want_ask_ = kNoPrice;
  std::int32_t bid_ready_ = kFirstQuote;
  std::int32_t ask_ready_ = kFirstQuote;
  Qty position_ = 0;
  std::int64_t cash_ = 0;   // half ticks times lots
  std::int64_t exits_ = 0;  // paid to empty the stock, the same unit
  std::uint64_t hash_ = 14695981039346656037ULL;
};

}  // namespace sixty
