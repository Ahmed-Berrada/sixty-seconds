#pragma once
#include <cstdint>
#include <vector>

#include "sixty/game.hpp"

namespace sixty {

// The robots see what the player sees (trades, mid price, own position), with
// a reaction time, and press one button at a time. None of them reads the true value.
enum class RobotKind : std::int32_t {
  Still,      // never touches the controls
  Distant,    // stays as far away as possible
  Balanced,   // leans its prices to empty its inventory, ignores the bursts
  Attentive,  // does the same, and steps back whenever trades speed up
  Reader,     // steps back only when the burst goes one way; quick fingers
  Apprentice, // the same with a person's reflexes: the opponent shown during the game
  Masher,     // presses the buttons at random: must not win
  Chaser,     // runs with the crowd to hold its stock through the jump: must not pay
  Count
};

struct Habits {
  std::int32_t reaction = 60;     // steps between a trade and the robot seeing it
  std::int32_t calm_width = 1;    // index in kWidths
  std::int32_t burst_trades = 8;  // trades within 25 steps that make it step back
  std::int32_t one_way = 60;      // share of the burst, in %, by which one side must lead
  std::int32_t wide = 4;          // index in kWidths when it steps back
  std::int32_t stay_wide = 125;
  std::int32_t lean = 2;          // skew = -position / lean
  std::int32_t decide_every = 25;
  std::int32_t press_every = 12;   // steps between two presses; 0 sets the prices at once
};

[[nodiscard]] Habits usual_habits(RobotKind kind);
// Someone new to the game: almost a second to notice, a third of a second per press.
[[nodiscard]] Habits slow_habits();

class Robot {
 public:
  Robot(RobotKind kind, const Habits& habits, std::uint64_t seed) : kind_(kind), h_(habits), rng_(seed, 9) {}
  void act(Game& game);

 private:
  struct Hit {
    std::int32_t step;
    std::int32_t side;  // +1 bought, -1 sold
  };
  [[nodiscard]] bool burst(std::int32_t seen) const;
  [[nodiscard]] std::int32_t direction(std::int32_t seen) const;

  void aim(Game& game, std::int32_t width, Price skew);
  void press(Game& game) const;
  [[nodiscard]] Qty known_position(const Game& game) const;

  RobotKind kind_;
  Habits h_;
  std::int32_t wide_until_ = 0;
  std::size_t next_ = 0;            // first trade not seen yet
  std::vector<Hit> hits_;  // one per step on which a trade was seen
  Rng rng_;
  Price chase_ = 0;                 // which way the crowd it follows was going
  std::int32_t goal_width_ = kStartWidth;
  Price goal_skew_ = 0;
};

Game play(RobotKind kind, std::uint64_t seed, const Params& params, const Habits& habits);
Game play(RobotKind kind, std::uint64_t seed);

}  // namespace sixty
