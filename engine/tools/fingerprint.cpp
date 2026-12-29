// Prints one fingerprint per robot and seed. CI compares the output of g++,
// clang and WebAssembly: a single different trade changes it.
#include <cinttypes>
#include <cstdio>

#include "sixty/robots.hpp"

int main() {
  for (std::uint64_t seed = 1; seed <= 40; ++seed)
    for (std::int32_t k = 0; k < static_cast<std::int32_t>(sixty::RobotKind::Count); ++k) {
      const sixty::Game g = sixty::play(static_cast<sixty::RobotKind>(k), seed);
      std::printf("%" PRIu64 " %d %016" PRIx64 " %" PRId64 "\n", seed, k, g.fingerprint(), g.result().total);
    }
  return 0;
}
