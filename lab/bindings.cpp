#include <nanobind/nanobind.h>
#include <nanobind/stl/tuple.h>

#include <stdexcept>
#include <tuple>

#include "sixty/robots.hpp"

namespace nb = nanobind;
using namespace sixty;

namespace {
// total, spread, adverse, inventory, exits (half ticks times lots), fills, fingerprint
using Row = std::tuple<std::int64_t, std::int64_t, std::int64_t, std::int64_t, std::int64_t, std::int64_t, std::uint64_t>;

Row row(const Game& g) {
  const Result r = g.result();
  return {r.total, r.spread, r.adverse, r.inventory, r.exits, static_cast<std::int64_t>(g.fills().size()), g.fingerprint()};
}
}  // namespace

NB_MODULE(_engine, m) {
  m.attr("RULES_VERSION") = kRulesVersion;

  m.def("play_robot", [](int kind, std::uint64_t seed) {
    if (kind < 0 || kind >= static_cast<int>(RobotKind::Count)) throw std::invalid_argument("unknown robot");
    return row(play(static_cast<RobotKind>(kind), seed));
  }, nb::arg("kind"), nb::arg("seed"), nb::call_guard<nb::gil_scoped_release>());

  m.def("play_trick", [](int distance, int threshold, int every, int stop_at, int period, int open, int after, int count, int shy, int from, std::uint64_t seed) {
    if (distance < 0 || distance >= static_cast<int>(kDistance.size()) || threshold < 0 || every < 1 || stop_at < 0 || period < 0 || open < 0 || after < 0 || count < 0 || shy < 0 || from < 0)
      throw std::invalid_argument("not a trick");
    return row(play(Trick{static_cast<Button>(distance), threshold, every, stop_at, period, open, after, count, shy, from}, seed));
  }, nb::arg("distance"), nb::arg("threshold"), nb::arg("every"), nb::arg("stop_at"), nb::arg("period"), nb::arg("open"), nb::arg("after"), nb::arg("count"), nb::arg("shy"), nb::arg("from"), nb::arg("seed"),
     nb::call_guard<nb::gil_scoped_release>());
}
