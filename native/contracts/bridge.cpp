#include "contracts/studio.hpp"
#include <algorithm>
#include <array>
#include <cmath>

namespace {
using namespace tt;
Snapshot state;
Events events;
constexpr int maxEvents = 16;
std::array<double, 39 + maxEvents * 7> packet;

// Field-wise serialization keeps C++ padding, bool sizes and enums out of the ABI.
const double* publish() {
  auto p = packet.data();
  auto vec = [&](Vec3 v) { *p++ = v.x; *p++ = v.y; *p++ = v.z; };
  *p++ = 1;
  *p++ = Hz;
  *p++ = state.tick;
  *p++ = static_cast<int>(state.phase);
  *p++ = state.server;
  for (int s : state.score) *p++ = s;
  for (int g : state.games) *p++ = g;
  vec(state.ball.position);
  vec(state.ball.velocity);
  vec(state.ball.spin);
  for (const auto& player : state.players) {
    vec(player.position);
    vec(player.paddle);
    const auto& q = player.rotation;
    vec({q.x, q.y, q.z});
    *p++ = q.w;
  }
  *p++ = events.count;
  for (int i = 0; i < std::clamp(events.count, 0, maxEvents); ++i) {
    const auto& e = events.items[i];
    *p++ = e.tick;
    *p++ = static_cast<int>(e.kind);
    *p++ = e.side;
    vec(e.position);
    *p++ = e.speed;
  }
  return packet.data();
}

double axis(double x, double minimum = -1) {
  return std::isfinite(x) ? std::clamp(x, minimum, 1.) : 0;
}
}

extern "C" {
int tt_hz() { return tt::Hz; }
const double* tt_reset(std::uint32_t seed) {
  state = tt::Snapshot{};
  events = tt::Events{};
  tt::engine::reset(state, seed);
  return publish();
}
const double* tt_step(double mx, double mz, double ax, double az,
                      double power, double spin, int swing, int serve) {
  const tt::InputCommand command{axis(mx), axis(mz), axis(ax), axis(az),
    axis(power, 0), axis(spin), swing != 0, serve != 0};
  events = tt::Events{};
  tt::engine::step(state, command, events);
  return publish();
}
}

#ifndef __EMSCRIPTEN__
#include <charconv>
#include <cstdio>
#include <string_view>

int main(int argc, char** argv) {
  if (argc >= 2 && std::string_view(argv[1]) == "--trace") {
    // Preserve --trace with no seed for existing single-fixture clients.
    if (argc > 3) return 6;
    std::uint32_t seed = 0;
    if (argc == 3) {
      const std::string_view text(argv[2]);
      const auto end = text.data() + text.size();
      const auto parsed = std::from_chars(text.data(), end, seed);
      if (parsed.ec != std::errc{} || parsed.ptr != end) return 6;
    }
    double x, z, ax, az, power, spin;
    int swing, serve;
    tt_reset(seed);
    while (std::scanf("%lf%lf%lf%lf%lf%lf%d%d", &x, &z, &ax, &az,
                      &power, &spin, &swing, &serve) == 8) {
      const auto p = tt_step(x, z, ax, az, power, spin, swing, serve);
      if (p[38] < 0 || p[38] > maxEvents) return 4;
      for (int j = 0; j < 39 + 7 * p[38]; ++j)
        std::printf("%.17g ", p[j]);
      std::putchar('\n');
    }
    return std::feof(stdin) ? 0 : 5;
  }
  if (tt_reset(1)[1] != 240) return 1;
  for (int i = 1; i <= 480; ++i) {
    const auto p = tt_step(0, 0, 0, 0, 0, 0, 0, i == 1);
    if (p[2] != i || p[38] < 0 || p[38] > maxEvents) return 2;
    for (int j = 0; j < 39 + 7 * p[38]; ++j)
      if (!std::isfinite(p[j])) return 3;
  }
}
#endif
