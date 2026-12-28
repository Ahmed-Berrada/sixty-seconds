#include <nanobind/nanobind.h>
#include <nanobind/stl/tuple.h>
#include <nanobind/stl/vector.h>

#include <stdexcept>
#include <tuple>

#include "sixty/robots.hpp"

namespace nb = nanobind;
using namespace sixty;

namespace {
// total, spread, adverse, inventory (half ticks times lots), fills, fingerprint
using Row = std::tuple<std::int64_t, std::int64_t, std::int64_t, std::int64_t, std::int64_t, std::uint64_t>;

Row row(const Game& g) {
  const Result r = g.result();
  return {r.total, r.spread, r.adverse, r.inventory, static_cast<std::int64_t>(g.fills().size()), g.fingerprint()};
}
}  // namespace

NB_MODULE(_engine, m) {
  m.attr("RULES_VERSION") = kRulesVersion;
  m.attr("START_WIDTH") = kStartWidth;
  m.attr("WIDTHS") = nb::cast(std::vector<Price>(kWidths.begin(), kWidths.end()));

  m.def("play_robot", [](int kind, std::uint64_t seed) {
    if (kind < 0 || kind >= static_cast<int>(RobotKind::Count)) throw std::invalid_argument("unknown robot");
    return row(play(static_cast<RobotKind>(kind), seed));
  }, nb::arg("kind"), nb::arg("seed"), nb::call_guard<nb::gil_scoped_release>());

  m.def("play_slow", [](std::uint64_t seed) { return row(play(RobotKind::Apprentice, seed, {}, slow_habits())); },
        nb::arg("seed"), nb::call_guard<nb::gil_scoped_release>());

  m.def("play_fixed", [](int width, std::uint64_t seed) {
    Game g(seed);
    g.set_quotes(width, 0);
    g.run_to_end();
    return row(g);
  }, nb::arg("width"), nb::arg("seed"), nb::call_guard<nb::gil_scoped_release>());
}
