#pragma once
#include <cstdint>
#include <vector>

#include "sixty/game.hpp"

namespace sixty {

// The robots see what the player sees (trades, mid price, own position), with
// a human-like reaction time. None of them reads the true value.
enum class RobotKind : std::int32_t {
  Still,      // never touches the controls
  Distant,    // stays as far away as possible
  Balanced,   // leans its prices to empty its inventory, ignores the bursts
  Attentive,  // does the same, and steps back when trades speed up
  Count
};

struct Habits {
  std::int32_t reaction = 40;     // steps between a trade and the robot seeing it
  std::int32_t calm_width = 2;    // index in kWidths
  std::int32_t burst_trades = 8;  // trades within 25 steps that make it step back
  std::int32_t stay_wide = 95;
  std::int32_t lean = 1;          // skew = -position / lean
  std::int32_t decide_every = 35;
};

class Robot {
 public:
  explicit Robot(RobotKind kind, const Habits& habits = {}) : kind_(kind), h_(habits) {}
  void act(Game& game);

 private:
  RobotKind kind_;
  Habits h_;
  std::int32_t wide_until_ = 0;
  std::size_t next_ = 0;            // first trade not seen yet
  std::vector<std::int32_t> hits_;  // steps on which at least one trade was seen
};

Game play(RobotKind kind, std::uint64_t seed, const Params& params = {}, const Habits& habits = {});

}  // namespace sixty
