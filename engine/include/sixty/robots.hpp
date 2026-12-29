#pragma once
#include <cstdint>
#include <vector>

#include "sixty/game.hpp"

namespace sixty {

// The robots press the player's four buttons and see what the player sees
// (trades, mid price, own stock), with a reaction time. None reads the true value.
enum class RobotKind : std::int32_t {
  Still,     // never presses anything
  Near,      // stays close all along, never empties its stock
  Far,       // stays far all along
  Keeper,    // stays close and empties any stock at once, ignores the crowds
  Wary,      // goes far at every crowd, whichever way it goes
  Slow,      // goes far only when the crowd goes one way: a beginner's reflexes
  Rival,     // a person's reflexes, and empties a stock that the coming jump would hurt
  Master,    // the same with quick fingers, and comes near when the crowd goes both ways
  Masher,    // presses at random: must not win
  Contrary,  // comes near when it should go far: must not pay
  Count
};

struct Habits {
  std::int32_t reaction = 60;  // steps between a trade and the robot seeing it
  std::int32_t pause = 25;     // steps between two presses
  std::int32_t stay = 125;     // steps spent on a crowd after the last sign of it
};

[[nodiscard]] Habits usual_habits(RobotKind kind);

class Robot {
 public:
  Robot(RobotKind kind, const Habits& habits, std::uint64_t seed) : kind_(kind), h_(habits), rng_(seed, 9) {}
  void act(Game& game);

 private:
  enum class Crowd { None, Selling, Buying, BothWays };
  struct Hit {
    std::int32_t step;
    std::int32_t side;  // +1 bought, -1 sold
  };
  [[nodiscard]] Crowd watch(const Game& game);
  [[nodiscard]] Qty known_position(const Game& game) const;

  RobotKind kind_;
  Habits h_;
  Rng rng_;
  std::size_t next_ = 0;   // first trade not seen yet
  std::vector<Hit> hits_;  // one per step on which a trade was seen
  std::int32_t away_until_ = 0;
  std::int32_t idle_until_ = 0;
};

Game play(RobotKind kind, std::uint64_t seed, const Params& params, const Habits& habits);
Game play(RobotKind kind, std::uint64_t seed);

// A rule that ignores the crowds. The study checks that none of them pays.
struct Trick {
  Button distance = Button::Near;
  Qty threshold = 0;          // empties the stock from this size on, 0 for never ...
  std::int32_t every = 10;    // ... looking every so many steps
  std::int32_t stop_at = 0;   // once that many euros ahead, empties and stays far
  std::int32_t period = 0;    // with a stopwatch: comes and goes over that many steps ...
  std::int32_t open = 0;      // ... there for the first ones, far for the others
  std::int32_t after = 0;     // comes only at the start, and that many steps after a jump of the price ...
  std::int32_t count = 0;     // ... and stays once it has seen that many jumps, 0 for never
  Qty shy = 0;                // goes far for two seconds whenever the stock reaches that size, 0 for never
  std::int32_t from = 0;      // stays far until that step
};
Game play(const Trick& trick, std::uint64_t seed, const Params& params = {});

}  // namespace sixty
