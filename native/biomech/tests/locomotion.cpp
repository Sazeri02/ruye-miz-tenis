#include "biomech/locomotion.hpp"

#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <initializer_list>
#include <limits>

using namespace tt;
using namespace tt::biomech;

namespace {
PlayerState athlete(double z = 2.) {
  return {{0, 0, z}, {.18, 1, 1.7}, {.5, 0, 0, .5}};
}

void sprint() {
  Motion m{};
  PlayerState p = athlete();
  InputCommand command{};
  command.moveX = 1;
  int ticks = 0;
  while (p.position.x < 1 && ++ticks < Hz) {
    step(m, p, 0, command);
    assert(m.acceleration.x <= 10.800001);
    assert(m.velocity.x <= 4.2);
    if (ticks == 24) assert(m.gait == Gait::shuffle && m.rightLoad < .3);
  }
  assert(ticks > 90 && ticks < 130);
  assert(m.gait == Gait::crossover);
  int stop = 0;
  while (m.velocity.x > 0 && ++stop < Hz) {
    step(m, p, 0, {});
    assert(m.acceleration.x >= -14.000001);
  }
  assert(stop <= 73 && p.position.x < 1.7);
  assert(p.paddle.x == .18 && p.rotation.w == .5);
  std::printf("1m %d ticks, stop %d ticks, total %.6fm\n", ticks, stop, p.position.x);
  for (int i = 0; i < Hz; ++i) step(m, p, 0, {});
  assert(m.gait == Gait::ready && m.balance > .999 && std::abs(m.rightLoad - .5) < 1e-6);
}

void targets() {
  PlayerState a = athlete(), b = athlete(-2);
  Motion near{}, far{};
  for (Vec3 goal : {Vec3{.6, 0, 2.4}, Vec3{-1.8, 0, 1.7}, Vec3{3, 0, 5.2}}) {
    for (int i = 0; i < 3 * Hz; ++i) {
      step(near, a, 0, track(near, a, 0, goal));
      step(far, b, 1, track(far, b, 1, {-goal.x, 0, -goal.z}));
      assert(a.position.x == -b.position.x && a.position.z == -b.position.z);
      assert(near.rightLoad == far.rightLoad && near.balance == far.balance);
      assert(a.position.y == 0 && a.position.z >= 1.61 && a.position.z <= 5.2);
      assert(std::abs(a.position.x) <= 3);
    }
    assert(std::abs(a.position.x - goal.x) < 1e-6 && std::abs(a.position.z - goal.z) < 1e-6);
  }
}

void retarget() {
  const Vec3 goal{.35, 0, 3.7};
  for (int runUp : {0, 40}) {
    PlayerState p = athlete();
    Motion m{};
    for (int i = 0; i < runUp; ++i) step(m, p, 0, {1});
    const double dx = goal.x - p.position.x;
    const double dz = goal.z - p.position.z;
    double over = 0, deviation = 0;
    int settling = 0;
    for (int i = 0; i < Hz * 2; ++i) {
      InputCommand shot{};
      shot.spin = -.6;
      const auto input = track(m, p, 0, goal, shot);
      assert(input.spin == shot.spin && std::hypot(input.moveX, input.moveZ) <= 1.000001);
      step(m, p, 0, input);
      const double x = p.position.x - goal.x, z = p.position.z - goal.z;
      over = std::max(over, x);
      deviation = std::max(deviation, std::abs(x * dz - z * dx) / std::hypot(dx, dz));
      if (std::hypot(x, z) > .005 || std::hypot(m.velocity.x, m.velocity.z) > .05)
        settling = i + 1;
    }
    assert(settling <= 216 && over < .005 && deviation < (runUp ? .18 : 1e-9));
    std::printf("run-up %d, deviation %.6fm, overshoot %.6fm, settle %d ticks\n",
                runUp, deviation, over, settling);
  }
}

void aroundTable() {
  Motion m{};
  PlayerState p = athlete();
  for (Vec3 goal : {Vec3{1.2, 0, .84}, Vec3{-.5, 0, 2}, Vec3{-1.1, 0, .65},
                    Vec3{1.1, 0, .65}, Vec3{0, 0, 2}}) {
    int arrival = 0;
    for (int i = 1; i <= 540; ++i) {
      step(m, p, 0, track(m, p, 0, goal));
      assert(std::hypot(m.acceleration.x, m.acceleration.z) <= 14.000001);
      assert(p.position.z >= 1.61 || std::abs(p.position.x) >= 1.0025);
      if (std::hypot(p.position.x - goal.x, p.position.z - goal.z) > .005)
        arrival = i;
    }
    assert(arrival < 480);
    if (goal.z < 1.37) {
      const Vec3 low{std::copysign(.72, goal.x), .7, goal.z};
      assert(reach(m, p, 0, low).obstructed);
    }
    std::printf("corner %.2f %.2f, settle %d ticks\n", goal.x, goal.z, arrival);
  }
}

void depthPush() {
  int starts = 0;
  double lowest = 1;
  for (double axis : {-1., 1.}) {
    for (int t = 12; t <= 155; ++t) {
      for (int pause : {0, 4, 8, 12, 18, 24}) {
        Motion m{};
        auto p = athlete(3);
        p.position.x = 1.5;
        for (int i = 1; i <= t + pause + 90; ++i) {
          const double z = i <= t ? axis : i > t + pause ? -axis : 0;
          const auto before = m.support;
          step(m, p, 0, {0, z});
          if (i <= t + pause || before != Support::both || m.support == Support::both ||
              axis * m.velocity.z >= 0) continue;
          const double load = m.support == Support::left ? 1 - m.rightLoad : m.rightLoad;
          lowest = std::min(lowest, load);
          ++starts;
          break;
        }
      }
    }
  }
  assert(starts == 1728 && lowest >= .45);
  std::printf("depth turn pushes %d, minimum initial share %.4f\n", starts, lowest);
}

void depthRelease() {
  double terminal = 0, over = 0;
  int ticks = 0;
  for (double axis : {-.9, .9}) {
    for (int run = 8; run <= 122; run += 2) {
      Motion m{};
      auto p = athlete(3);
      p.position.x = 1.35;
      for (int i = 0; i < run; ++i) step(m, p, 0, {0, axis});
      const double start = p.position.z;
      const double speed = std::abs(m.velocity.z);
      // A tiny opposite stick offset should brake like a release.
      auto trim = m;
      auto copy = p;
      step(trim, copy, 0, {0, -axis * 1e-7});
      for (int t = 1; t <= 55; ++t) {
        const double old = m.velocity.z;
        step(m, p, 0, {});
        if (t == 1) assert(std::abs(m.velocity.z - trim.velocity.z) < 1e-6);
        assert(std::abs(m.velocity.z) < std::abs(old) && m.velocity.z * old >= 0);
        if (m.velocity.z == 0) {
          terminal = std::max(terminal, std::abs(m.acceleration.z));
          over = std::max(over, std::abs(p.position.z - start) - speed * speed / 28.);
          ticks = std::max(ticks, t);
          break;
        }
      }
      assert(m.velocity.z == 0);
    }
  }
  assert(terminal < 4 && over < .008 && ticks <= 52);
  std::printf("depth turn release %.3f m/s^2 maximum, %.3f mm extra, %d ticks\n",
              terminal, over * 1000, ticks);
}

// The key timing in court.mjs, sampled here at every simulation tick.
void depthTurn() {
  Motion m{};
  auto p = athlete(1.92);
  double minCrouch = 1, maxChange = 0;
  for (int i = 1; i <= 724; ++i) {
    InputCommand input{};
    if (i <= 105) input.moveX = 1;
    if ((i >= 193 && i <= 278) || (i >= 399 && i <= 499)) input.moveZ = -1;
    if ((i >= 279 && i <= 398) || (i >= 500 && i <= 590)) input.moveZ = 1;
    const double prior = m.acceleration.z;
    step(m, p, 0, input);
    maxChange = std::max(maxChange, std::abs(m.acceleration.z - prior));
    if (i == 648) {
      assert(m.velocity.z == 0 && m.depthPlant > .3 && m.compression > .01);
      assert(m.stanceWidth > .61);
      std::printf("depth turn hold %.3f mm, stance %.3f m\n", m.compression * 1000, m.stanceWidth);
    }
    if (i >= 250 && i <= 310) minCrouch = std::min(minCrouch, m.compression);
    assert(valid(m) && !m.airborne);
  }
  assert(m.depthPlant == 0 && std::abs(m.compression) < .001 && m.stanceWidth < .58);
  assert(maxChange < 14 && p.position.z >= 1.45 && p.position.z < 1.50);
  std::printf("depth turn peak acceleration change %.3f m/s^2, final z %.4f m\n",
              maxChange, p.position.z);
  assert(minCrouch > .025 && minCrouch < .04 && m.balance > .98);
  std::printf("depth turn minimum compression %.3f mm\n", minCrouch * 1000);
}

void reversalBudget() {
  for (const bool stroke : {false, true}) {
    int crossed = 0;
    double peak = 0;
    for (int first = 30; first <= 160; ++first) {
      Motion m{};
      auto p = athlete();
      p.position.x = -1;
      for (int i = 1; i < first + 100; ++i) {
        const auto previous = m;
        InputCommand input{i <= first ? 1. : -1.};
        input.swing = stroke && !m.strokeTicks && i > first && m.velocity.x < .22;
        step(m, p, 0, input);
        if (previous.velocity.x <= 0 || m.velocity.x >= 0) continue;
        assert(!stroke || m.strokeTicks > 21);
        const double drive = 10.8 * (.72 + .28 * previous.balance) * (stroke ? .7 : 1.);
        const double time = previous.velocity.x / 14. - m.velocity.x / drive;
        peak = std::max(peak, time / Dt);
        ++crossed;
        break;
      }
    }
    assert(crossed == 131 && peak < 1.000001);
    std::printf("reversal stroke %d, peak tick fraction %.6f\n", int(stroke), peak);
  }
}

// Cut while accelerating and at cruise. Measure along the incoming
// heading since approach and retreat have different speed envelopes.
void loadedCuts() {
  double jump = 0, extra = 0;
  int turns = 0;
  for (double x : {-1., -.5, .5, 1.}) {
    for (double z : {-1., -.5, 0., .5, 1.}) {
      for (int run = 24; run <= 108; run += 6) {
        Motion m{}, mirror{};
        auto p = athlete(3.2), far = athlete(-3.2);
        for (int t = 0; t < run; ++t) {
          step(m, p, 0, {x, z});
          step(mirror, far, 1, {-x, -z});
        }
        const auto origin = p.position;
        const auto v = m.velocity;
        const double speed = std::hypot(v.x, v.z);
        const int limit = int(std::ceil(speed / (14 * Dt))) + 8;
        for (int t = 0; t < limit; ++t) {
          const auto a = m.acceleration;
          step(m, p, 0, {-x, -z});
          step(mirror, far, 1, {x, z});
          assert(valid(m) && valid(mirror) && !m.airborne);
          assert(p.position.x == -far.position.x && p.position.z == -far.position.z);
          assert(m.rightLoad == mirror.rightLoad && m.balance == mirror.balance);
          assert(m.plantTicks == mirror.plantTicks && m.stanceWidth == mirror.stanceWidth);
          assert(std::hypot(m.acceleration.x, m.acceleration.z) <= 14.000001);
          if (!t) {
            assert(m.gait == Gait::brake && m.acceleration.x * v.x + m.acceleration.z * v.z < 0);
            jump = std::max(jump, std::hypot(m.acceleration.x - a.x, m.acceleration.z - a.z));
          }
          const double distance = ((p.position.x - origin.x) * v.x
                                   + (p.position.z - origin.z) * v.z) / speed;
          // Reference stopping distance at a constant 14 m/s².
          extra = std::max(extra, distance - speed * speed / 28.);
          if (m.velocity.x * v.x + m.velocity.z * v.z <= 0) {
            ++turns;
            break;
          }
        }
      }
    }
  }
  std::printf("%d mirrored cuts, acceleration change %.3f m/s^2, extra travel %.3f mm\n",
              turns, jump, extra * 1000);
  assert(turns == 300 && jump < 12 && extra < .020);
}

void lateralPlant() {
  double peakChange = 0, previous = 0, widest = 0;
  for (int mmPerSec = 1300; mmPerSec <= 2200; ++mmPerSec) {
    Motion m{};
    auto p = athlete();
    for (int t = 0; t < 120; ++t) step(m, p, 0, {mmPerSec / 4200.});
    // A 2 mm/s trim can cross the same threshold as a full stop.
    auto trim = m;
    auto copy = p;
    for (int t = 0; t < 48; ++t) {
      step(trim, copy, 0, {(mmPerSec - 2.) / 4200.});
      assert(trim.plantTicks == 0 && trim.stanceWidth == .57);
    }
    double width = m.stanceWidth;
    for (int t = 0; t < Hz; ++t) {
      const double speed = m.velocity.x;
      step(m, p, 0, {});
      width = std::max(width, m.stanceWidth);
      if (speed > 0 && m.velocity.x == 0 && mmPerSec >= 2140) {
        assert(m.support == Support::both && m.rightLoad > .75);
        assert(m.plantTicks > 0 && m.balance < .68 && m.stanceWidth > .7);
      }
    }
    assert(m.velocity.x == 0 && !m.plantTicks && m.stanceWidth < .571 && m.balance > .999);
    if (previous) peakChange = std::max(peakChange, std::abs(width - previous));
    previous = width;
    widest = std::max(widest, width);
  }
  std::printf("901 shuffle stops, peak stance %.3f m, largest adjacent change %.3f mm\n",
              widest, peakChange * 1000);
  assert(widest > .7 && peakChange < .007);
}

// Alternating input must not pair a softened brake with a full push
// on every cycle. Include a canceled cut while already in motion.
void canceledCuts() {
  double drift = 0, late = 0;
  for (auto axis : {InputCommand{1}, InputCommand{0, 1}}) {
    for (int run : {0, 60}) {
      for (int hold : {1, 2, 3, 4}) {
        Motion m{};
        auto p = athlete(3.2);
        for (int t = 0; t < run; ++t) step(m, p, 0, axis);
        for (int t = 0; t < 3 * Hz; ++t) {
          const double sign = (t / hold) % 2 ? 1. : -1.;
          step(m, p, 0, {sign * axis.moveX, sign * axis.moveZ});
          if (!run) drift = std::max(drift, std::hypot(p.position.x, p.position.z - 3.2));
          if (t >= 2 * Hz) late = std::max(late, std::hypot(m.velocity.x, m.velocity.z));
        }
        for (int t = 0; t < 24; ++t) step(m, p, 0, axis);
        assert(m.velocity.x * axis.moveX + m.velocity.z * axis.moveZ > .85);
        step(m, p, 0, {});
        assert(m.driveRequest.x == 0 && m.driveRequest.z == 0);
      }
    }
  }
  std::printf("canceled cuts, drift %.3f mm, late speed %.3f m/s\n", drift * 1000, late);
  assert(drift < .008 && late < .15);
}

void supportAtStop() {
  int count = 0, shortest = Hz;
  for (const double next : {0., -1.}) {
    for (int first = 30; first <= 160; ++first) {
      Motion m{};
      auto p = athlete();
      p.position.x = -1;
      int since = 0;
      for (int i = 1; i < first + 100; ++i) {
        const auto previous = m.support;
        step(m, p, 0, {i <= first ? 1. : next});
        if (m.support == previous) continue;
        if (previous != Support::both) {
          ++count;
          shortest = std::min(shortest, i - since);
        }
        since = i;
      }
    }
  }
  assert(shortest > 6 && count >= 800);
  std::printf("tracking support intervals %d, shortest %d ticks\n", count, shortest);
}

void reversal() {
  int changes = 0;
  for (int first = 30; first <= 160; ++first) {
    Motion m{};
    auto p = athlete();
    p.position.x = -1;
    int lastChange = 0;
    for (int i = 1; i < first + 100; ++i) {
      const auto previous = m.gait;
      step(m, p, 0, {i <= first ? 1. : -1.});
      if (i <= first) continue;
      assert(m.gait != Gait::ready);
      if (m.gait != previous) {
        ++changes;
        assert(i - lastChange >= 4);
        lastChange = i;
      }
    }
    assert(m.velocity.x < 0);
    for (int i = 0; i < Hz; ++i) step(m, p, 0, {});
    assert(m.gait == Gait::ready);
  }
  std::printf("rapid reversals 131, gait changes %d\n", changes);
}

void pursuit() {
  Motion m{};
  auto p = athlete(.65);
  p.position.x = 1.2025;
  int changes = 0, spikes = 0;
  double peak = 0;
  for (int i = 1; i <= Hz * 10; ++i) {
    const Vec3 goal{1.1025 + .1 * std::cos(8. * i / Hz), 0, .65};
    const auto old = m;
    step(m, p, 0, track(m, p, 0, goal));
    assert(p.position.x >= 1.0025 && valid(m));
    if (i <= Hz) continue;
    peak = std::max(peak, std::abs(p.position.x - goal.x));
    changes += m.gait != old.gait;
    spikes += std::abs(m.acceleration.x - old.acceleration.x) > 5.;
  }
  assert(changes < 24 && spikes == 0 && peak < .025);
  std::printf("pursuit changes %d, acceleration spikes %d, peak error %.3f mm\n",
              changes, spikes, peak * 1000);
}

void laneEntry() {
  for (const double sign : {-1., 1.}) {
    Motion m{};
    auto p = athlete(1.92);
    const Vec3 goal{sign * 1.0025, 0, .65};
    int entry = 0, settle = 0;
    double over = 0;
    for (int i = 1; i <= 340; ++i) {
      step(m, p, 0, track(m, p, 0, goal));
      assert(p.position.z >= 1.61 || sign * p.position.x >= 1.0025);
      if (p.position.z < 1.61 && !entry) entry = i;
      over = std::max(over, sign * (p.position.x - goal.x));
      if (std::hypot(p.position.x - goal.x, p.position.z - goal.z) > .005 ||
          std::hypot(m.velocity.x, m.velocity.z) > .05) settle = i;
    }
    assert(entry > 0 && entry <= 145 && settle <= 280 && over < .05);
    std::printf("lane entry %d, settle %d, lateral excursion %.3f mm\n", entry, settle, over * 1000);
  }
}

void cornerPrecision() {
  for (double sign : {-1., 1.}) {
    for (double z : {.58, .95, 1.54}) {
      Motion motion{};
      auto p = athlete(1.61);
      p.position.x = sign * 1.005;
      const Vec3 goal{sign * 1.0025, 0, z};
      for (int i = 0; i < Hz * 2; ++i)
        step(motion, p, 0, track(motion, p, 0, goal));
      assert(std::hypot(p.position.x - goal.x, p.position.z - z) < 1e-6);
    }
  }
}

void boundarySteering() {
  Motion m{};
  PlayerState p = athlete();
  InputCommand input{};
  unsigned seed = 40;
  auto axis = [&]() {
    seed = seed * 1664525u + 1013904223u;
    return int(seed >> 29) % 3 - 1;
  };
  double peak = 0;
  for (int i = 0; i < 240000; ++i) {
    if (i % 113 == 0) {
      input.moveX = axis();
      input.moveZ = axis();
    }
    step(m, p, 0, input);
    assert(valid(m));
    const double a = std::hypot(m.acceleration.x, m.acceleration.z);
    peak = std::max(a, peak);
    assert(a <= 14.000001);
    assert(std::hypot(m.velocity.x / 4.2, m.velocity.z / (m.velocity.z > 0 ? 2.65 : 3.15))
           <= 1.000001);
    assert(p.position.z >= .55 && p.position.z <= 5.2 && std::abs(p.position.x) <= 3);
    assert(p.position.z >= 1.61 || std::abs(p.position.x) >= 1.0025);
  }
  std::printf("240000 ticks, peak acceleration %.6f m/s^2\n", peak);
}

void analogStability() {
  for (double axis : {.45, .7, .9}) {
    Motion m{};
    PlayerState p = athlete();
    p.position.x = -1.5;
    double peak = 0;
    for (int i = 1; i <= 205; ++i) {
      const auto previous = m.gait;
      step(m, p, 0, {axis + ((i % 2) ? .004 : -.004)});
      if (i > 120) {
        assert(m.gait == previous && m.gait != Gait::brake);
        peak = std::max(peak, std::abs(m.acceleration.x));
      }
    }
    assert(peak < .65 && std::abs(m.velocity.x - 4.2 * axis) < .002);
    step(m, p, 0, {});
    assert(m.gait == Gait::brake && m.acceleration.x < -13.99);
    std::printf("analog %.2f peak %.3f m/s^2, release %.3f\n", axis, peak, m.acceleration.x);
  }
}

void weightTransfer() {
  for (double axis : {.45, 1.}) {
    PlayerState a = athlete(), b = athlete(-2);
    Motion m{}, mirror{};
    a.position.x = -1;
    b.position.x = 1;
    double lo = 1, hi = 0;
    int changes = 0;
    for (int tick = 1; tick <= 170; ++tick) {
      const auto previous = m.support;
      step(m, a, 0, {axis});
      step(mirror, b, 1, {-axis});
      assert(m.stepPhase >= 0 && m.stepPhase < 1);
      assert(m.rightLoad == mirror.rightLoad && m.support == mirror.support);
      if (m.support != previous && previous != Support::both) ++changes;
      if (tick > 120) {
        assert(m.gait == (axis < 1 ? Gait::shuffle : Gait::crossover));
        lo = std::min(lo, m.rightLoad);
        hi = std::max(hi, m.rightLoad);
      }
    }
    assert(changes >= 2 && hi - lo > .4);
    std::printf("axis %.2f, load %.3f..%.3f, %d support changes\n", axis, lo, hi, changes);
  }
}

void splitFlight() {
  for (double start : {0., 2.99}) {
    PlayerState p = athlete();
    p.position.x = start;
    Motion m{};
    int airTicks = 0;
    double peak = 0;
    for (int i = 0; i < 36; ++i) {
      const auto previous = m;
      InputCommand command{};
      command.moveX = i < 10 || start > 0 ? 1 : -1;
      command.swing = i == 17;
      step(m, p, 0, command, i == 0);
      assert(p.position.x <= 3 && m.lift >= 0);
      if (m.airborne) {
        assert(m.support == Support::flight);
        ++airTicks;
        assert(m.velocity.x == previous.velocity.x && m.acceleration.x == 0);
        assert(m.rightLoad == previous.rightLoad && m.compression == previous.compression);
        peak = std::max(peak, m.lift);
      }
    }
    if (start == 0) {
      assert(airTicks == 16 && std::abs(peak - .00545) < 1e-12 && m.velocity.x < 0);
    } else {
      assert(airTicks == 0);
    }
    std::printf("split x=%.2f, %d airborne ticks, apex %.3fmm\n", start, airTicks, peak * 1000);
  }
}

void pelvisResponse() {
  double peakDrop = 0, peakRise = 0;
  int airborne = 0;
  for (int cue = -1; cue < 200; ++cue) {
    Motion m{};
    PlayerState p = athlete(2.4);
    for (int i = 0; i < 300; ++i) {
      InputCommand input{};
      input.moveX = i < 110 && cue >= 32 ? 1 : 0;
      input.swing = i == 0 && cue == -1;
      const double start = m.compression - m.lift;
      const double velocity = m.compressionVelocity;
      step(m, p, 0, input, i == cue);
      const double measured = ((m.compression - m.lift) - start) * Hz;
      assert(std::abs(measured - m.compressionVelocity) < 1e-9);
      const double acceleration = (measured - velocity) * Hz;
      if (m.airborne) {
        ++airborne;
        assert(std::abs(acceleration - 9.81) < 1e-9);
      }
      peakDrop = std::max(peakDrop, acceleration);
      peakRise = std::max(peakRise, -acceleration);
    }
  }
  assert(airborne > 0 && peakDrop <= 9.810001 && peakRise <= 23.000001);
  std::printf("vertical acceleration down %.4f, up %.4f, flight ticks %d\n",
              peakDrop, peakRise, airborne);
}

void pressureConservation() {
  auto p = athlete();
  Motion m{};
  int air = 0;
  for (int i = 0; i < 5000; ++i) {
    InputCommand shot{};
    const int t = i % 250;
    shot.moveX = t < 60 ? .75 : t < 130 ? -.8 : 0.;
    shot.moveZ = t < 120 ? -.45 : t < 180 ? .65 : 0.;
    shot.swing = t == 38;
    step(m, p, 0, shot, t == 0);
    const auto f = pressure(m);
    const double sum = f.leftHeel + f.leftToe + f.rightHeel + f.rightToe;
    assert(std::min({f.leftHeel, f.leftToe, f.rightHeel, f.rightToe}) >= 0);
    if (m.airborne) {
      ++air;
      assert(sum == 0);
    } else {
      assert(std::abs(sum - 1) < 1e-12);
      assert(std::abs(f.rightHeel + f.rightToe - m.rightLoad) < 1e-12);
      assert(std::abs(f.leftToe + f.rightToe - m.forefootLoad) < 1e-12);
    }
  }
  assert(air >= 16);
  std::printf("pressure %d grounded, %d airborne\n", 5000 - air, air);
}

void shoulderTurn() {
  Motion m{};
  auto p = athlete(2.4);
  double peak = 0;
  for (int tick = 0; tick < 300; ++tick) {
    const Motion before = m;
    InputCommand input{};
    input.moveZ = tick < 30 ? -.8 : tick < 80 ? .8 : 0;
    input.power = 1;
    input.swing = tick == 27;
    step(m, p, 0, input);
    peak = std::max(peak, std::abs(m.shiftVelocity - before.shiftVelocity) * Hz);
    assert(m.forwardShift >= -.055 && m.forwardShift <= .08);
    assert(std::abs((m.forwardShift - before.forwardShift) * Hz - m.shiftVelocity) < 1e-12);
  }
  assert(peak <= 32.000001 && std::abs(m.forwardShift) < 1e-6);
  std::printf("shoulder acceleration %.4f m/s^2\n", peak);
}

void strokeReserve() {
  auto p = athlete();
  Motion m{};
  double low = 1;
  for (int i = 0; i <= 200; ++i) {
    InputCommand input{};
    input.swing = i == 0;
    input.power = 1;
    step(m, p, 0, input);
    low = std::min(low, m.balance);
    assert(p.position.x == 0 && p.position.z == 2);
    if (i == 32) {
      const auto projection = reach(m, p, 0, {0, 1.1, .5});
      assert(m.balance < .95 && 2 - projection.closest.z < 1);
    }
  }
  assert(low > .85 && low < .95 && m.balance > .999);
  std::printf("stationary stroke min balance %.4f, recovered %.4f\n", low, m.balance);
}

void counterExchange() {
  Motion motion[2]{};
  PlayerState players[2]{athlete(), athlete(-2)};
  players[1].paddle.x = -.18;
  // Midpoint stress case in docs/reference/calibration.md rounded to
  // 240 Hz, relative to the first predicted contact. No inferred speeds.
  constexpr int contact[]{17, 180, 281, 396};
  for (int tick = 0; tick <= contact[3] + 72; ++tick) {
    for (int side = 0; side < 2; ++side) {
      InputCommand input{};
      input.power = .85;
      bool split = false;
      for (int i = 0; i < 4; ++i) {
        if (i % 2 == side) input.swing |= tick == contact[i] - 17;
        else split |= tick == contact[i] + 1;
      }
      Motion& m = motion[side];
      step(m, players[side], side, input, split);
      for (int i = side; i < 4; i += 2) {
        const int elapsed = tick - contact[i];
        if (elapsed == 0) assert(m.forefootLoad > .62 && m.forwardShift > .012);
        if (elapsed == 16) assert(m.forwardShift > .02 && m.rightLoad < .4);
        if (elapsed == 72) {
          assert(m.strokeTicks == 0 && std::abs(m.forefootLoad - .56) < .001);
          assert(m.forwardShift < .001 && m.compression < .001);
        }
      }
    }
  }
}

void stepIntoStroke() {
  for (bool withdraw : {false, true}) {
    PlayerState player = athlete(2.05);
    Motion m{};
    double impact = 0;
    for (int i = 0; i < 140; ++i) {
      InputCommand command{};
      command.moveZ = i < 25 ? -.65 : (withdraw && i < 60 ? .65 : 0.);
      command.swing = i == 18;
      command.power = .9;
      step(m, player, 0, command);
      if (i == 35) impact = m.forwardShift;
      if (i == 55) {
        if (withdraw) assert(m.stepIn == 0);
        else assert(m.stepIn > .5 && m.forwardShift > .025);
      }
      assert(m.forwardShift <= .08 && m.forwardShift >= -.055);
    }
    assert(impact > .035 && m.stepIn == 0 && std::abs(m.forwardShift) < .001);
    std::printf("short stroke shoulder displacement %.3fmm\n", impact * 1000);
  }
}

void longitudinalLoad() {
  for (double axis : {-.55, .55}) {
    Motion a{}, b{};
    auto near = athlete(2.25), far = athlete(-2.25);
    double push = 0, plant = 0;
    for (int i = 1; i <= 192; ++i) {
      const double z = i <= 55 ? axis : 0.;
      step(a, near, 0, {0, z});
      step(b, far, 1, {0, -z});
      assert(a.forwardShift == b.forwardShift && a.forefootLoad == b.forefootLoad);
      assert(a.forefootLoad > 0 && a.forefootLoad < 1);
      if (i == 20) push = a.forefootLoad;
      if (i == 55) {
        const auto projected = reach(a, near, 0, {0, 1.1, near.position.z - 1.4});
        const double extent = near.position.z - projected.closest.z;
        assert(axis < 0 ? extent > .98 : extent < .94);
      }
      if (i == 75) plant = a.forefootLoad;
    }
    assert(axis < 0 ? plant - push > .3 : push - plant > .3);
    assert(std::abs(a.forwardShift) < .0001 && std::abs(a.forefootLoad - .56) < .0001);
    std::printf("depth axis %.2f, toe load %.4f to %.4f\n", axis, push, plant);
  }
}

void rapidReturns() {
  for (const bool service : {false, true}) {
    Motion m{};
    auto p = athlete();
    for (int i = 0; i < 240; ++i) {
      InputCommand shot{};
      shot.serve = service && i == 0;
      shot.swing = !shot.serve; // stress every possible boundary
      shot.power = i % 2;
      step(m, p, 0, shot);
      const int elapsed = i - (service ? 104 : 0);
      assert(m.service == (elapsed < 0));
      assert(m.strokeTicks == (elapsed < 0 ? 133 - i : 55 - elapsed % 33));
      if (elapsed >= 0) assert(m.strokeDrive == ((i - elapsed % 33) % 2 ? 1. : .55));
    }
  }
}

void plantedStroke() {
  for (bool service : {false, true}) {
    auto right = athlete(), left = athlete(), far = athlete(-2);
    right.paddle.x = .31;
    left.paddle.x = far.paddle.x = -.31;
    Motion a{}, b{}, other{};
    const int impact = service ? 95 : 17;
    double contactLoad = 0, followLoad = 0;
    for (int t = 0; t <= impact + 105; ++t) {
      InputCommand shot{};
      shot.power = .9;
      shot.serve = service && t == 0;
      shot.swing = !service && t == 0;
      step(a, right, 0, shot);
      step(b, left, 0, shot);
      step(other, far, 1, shot);
      assert(a.rightLoad == other.rightLoad);
      assert(std::abs(a.rightLoad + b.rightLoad - 1) < 1e-12);
      if (t == impact) {
        contactLoad = a.rightLoad;
        assert(a.strokeTicks == 38 && a.compression > .025 && a.rightLoad > .6);
      }
      if (t == impact + 15) followLoad = a.rightLoad;
    }
    assert(followLoad < .4 && std::abs(a.rightLoad - .5) < .001);
    assert(a.strokeTicks == 0 && a.strokeLoad == 0 && right.position.x == 0);
    std::printf("stroke at %d, right load %.4f to %.4f\n", impact + 1, contactLoad, followLoad);
  }
}

void retreatAndPlant() {
  Motion m{}, other{};
  PlayerState near = athlete(), far = athlete(-2);
  near.position.x = -.9;
  far.position.x = .9;
  double low = 0, planted = 0;
  for (int i = 1; i <= 380; ++i) {
    step(m, near, 0, i <= 145 ? InputCommand{1, .7} : InputCommand{});
    step(other, far, 1, i <= 145 ? InputCommand{-1, -.7} : InputCommand{});
    assert(m.stanceWidth == other.stanceWidth && m.compression == other.compression);
    if (i == 145) {
      assert(m.gait == Gait::crossover && m.compression > .02 && !m.plantTicks);
      low = m.compression;
    }
    if (i == 210) {
      assert(m.plantTicks > 0 && m.support == Support::both);
      assert(m.stanceWidth > .7 && m.rightLoad > .75);
      planted = m.stanceWidth;
    }
  }
  assert(!m.plantTicks && m.compression < .001 && m.stanceWidth < .571);
  std::printf("retreat compression %.3fmm, plant %.3fm, recovery %.3fm\n",
              low * 1000, planted, m.stanceWidth);
}

void missingData() {
  Motion m{};
  PlayerState p = athlete(3.8);
  p.position.x = -1.75;
  const double bad = std::numeric_limits<double>::quiet_NaN();
  const Vec3 missing{bad, 0, bad};
  for (int t = 0; t < Hz; ++t) step(m, p, 0, track(m, p, 0, missing));
  assert(p.position.x == -1.75 && p.position.z == 3.8);
  for (auto field : {&Motion::balance, &Motion::forefootLoad, &Motion::rightLoad,
                     &Motion::forwardShift, &Motion::shiftVelocity, &Motion::compression,
                     &Motion::compressionVelocity, &Motion::stanceWidth, &Motion::depthPlant, &Motion::lift,
                     &Motion::stepPhase, &Motion::stepIn, &Motion::strokeLoad, &Motion::strokeDrive}) {
    m.*field = bad;
    assert(!valid(m));
    const auto rejected = reach(m, p, 0, p.position);
    assert(!rejected.reachable && std::isfinite(rejected.closest.z));
    assert(forecast(m, p, 0, p.position, &p.position, 1).first < 0);
    step(m, p, 0, {});
    assert(valid(m) && p.position.x == -1.75 && p.position.z == 3.8);
  }
  m.splitTicks = -1;
  assert(!valid(m));
  m = {};
  m.driveRequest.z = bad;
  assert(!valid(m));
  m = {};
  m.support = Support::flight;
  assert(!valid(m));
}

void midStepReplay() {
  PlayerState player = athlete();
  Motion motion{};
  for (int i = 0; i < 18; ++i) step(motion, player, 0, {.1}, i == 0);
  assert(motion.airborne);
  auto replay = motion;
  auto copy = player;
  for (int i = 0; i < 480; ++i) {
    InputCommand input{};
    input.moveX = i < 225 ? .6 : -.92;
    input.moveZ = i % 101 < 60 ? .4 : -.5;
    input.swing = i == 7 || i == 350;
    step(motion, player, 0, input);
    // Interleave another world to detect accidental static controller state.
    PlayerState other = athlete(-2);
    Motion spare{};
    step(spare, other, 1, {-1}, true);
    step(replay, copy, 0, input);
    assert(player.position.x == copy.position.x && player.position.z == copy.position.z);
    assert(motion.support == replay.support && motion.gait == replay.gait);
    assert(motion.balance == replay.balance && motion.rightLoad == replay.rightLoad);
    assert(motion.stepPhase == replay.stepPhase && motion.lift == replay.lift);
  }
}

void forecastTiming() {
  Motion m{};
  PlayerState p = athlete();
  constexpr Vec3 stance{1.75, 0, 2};
  std::array<Vec3, Hz + 1> targets{};
  targets.fill({1.8, 1.05, 1.5});
  const auto wide = forecast(m, p, 0, stance, targets.data(), targets.size());
  assert(wide.first == 108 && wide.last == Hz);
  assert(forecast(m, p, 0, stance, targets.data(), wide.first).first == -1);
  assert(forecast(m, p, 0, stance, nullptr, 1).first == -1);
  targets.fill({.1, 1.05, 1.5});
  const auto near = forecast(m, p, 0, stance, targets.data(), targets.size());
  assert(near.first == 0 && near.last == 99);
  assert(p.position.x == 0 && m.velocity.x == 0);
  for (int i = 0; i < 80; ++i) step(m, p, 0, {1});
  assert(forecast(m, p, 0, stance, targets.data(), targets.size()).last == 19);
  // A trajectory with a one-tick gap must yield two distinct opportunities.
  targets[8].y = 3;
  assert(forecast(m, p, 0, stance, targets.data(), targets.size()).last == 7);
  // Validate moving-target prediction from halfway through a split step
  // against a complete independent tick run on the same inputs.
  m = {};
  p = athlete();
  for (int i = 0; i < 18; ++i) step(m, p, 0, {}, i == 0);
  for (int i = 0; i <= Hz; ++i) targets[i] = {1.45, 1.1, .4 + .01 * i};
  const auto crossing = forecast(m, p, 0, stance, targets.data(), targets.size());
  assert(crossing.first > 0 && crossing.last < Hz);
  for (int i = 0; i <= Hz; ++i) {
    if (i > 0) step(m, p, 0, track(m, p, 0, stance));
    assert(reach(m, p, 0, targets[i]).reachable == (i >= crossing.first && i <= crossing.last));
  }
  std::printf("reach ticks wide %d..%d, near %d..%d, moving %d..%d\n",
              wide.first, wide.last, near.first, near.last, crossing.first, crossing.last);
}

void gripReach() {
  for (int side : {0, 1}) {
    const double s = side ? -1. : 1.;
    auto p = athlete(s * 2.);
    p.paddle = {.31 * s, 1., 1.65 * s};
    const Vec3 cross{-.88 * s, 1.02, 1.75 * s};
    const Vec3 open{.88 * s, cross.y, cross.z};
    // Both requests fit the old blade ellipsoid. Only the one across
    // the racket shoulder needs more room for the rolling handle.
    const auto backhand = reach({}, p, side, cross);
    const auto forehand = reach({}, p, side, open);
    assert(backhand.effort == forehand.effort && backhand.effort < 1);
    assert(!backhand.reachable && !backhand.bodyLimited && !backhand.obstructed);
    assert(forehand.reachable && forehand.closest.x == open.x);
    const auto b = backhand.closest;
    assert(std::abs(std::hypot(b.x - .192 * s, b.y - 1.28, b.z - 1.85 * s) + .13 - 1.18) < 1e-12);
    assert(reach({}, p, side, b).reachable);
    // Clip on the original request ray, without sliding toward the net.
    const double k = b.x / cross.x;
    assert(k > .9 && k < 1);
    assert(std::abs(b.y - 1.1 - k * (cross.y - 1.1)) < 1e-12);
    assert(std::abs(b.z - 1.85 * s - k * (cross.z - 1.85 * s)) < 1e-12);

    // A step toward the backhand opens a real window. Forecast must
    // not count the earlier, blade-only opportunity while still at rest.
    std::array<Vec3, Hz / 2> targets{};
    targets.fill(cross);
    const auto window = forecast({}, p, side, {-.5 * s, 0, 2. * s}, targets.data(), targets.size());
    assert(window.first > 0 && window.first < Hz / 4 && window.last == Hz / 2 - 1);
  }
}

void edgeContinuity() {
  double peak = 0;
  for (double sign : {-1., 1.}) {
    auto player = athlete(1.61);
    player.position.x = sign * .72;
    for (double y : {.18, .46, .6, .7, .76, .8}) {
      Vec3 previous{};
      for (int i = 0; i <= 1000; ++i) {
        const Vec3 target{sign * (.1 + .001 * i), y, 1.12};
        const auto result = reach({}, player, 0, target);
        const auto p = result.closest;
        assert(reach({}, player, 0, p).reachable);
        assert(p.y >= .76 || std::abs(p.x) >= .7625 || p.z >= 1.37);
        if (i > 0)
          peak = std::max(peak, std::hypot(p.x - previous.x, p.y - previous.y, p.z - previous.z));
        previous = p;
      }
    }
  }
  assert(peak < .008);
  std::printf("maximum edge step %.3f mm per 1 mm\n", peak * 1000);
}

void lowStance() {
  auto p = athlete();
  Motion m{};
  InputCommand stroke{};
  stroke.swing = true;
  step(m, p, 0, stroke);
  for (int i = 1; i <= 160; ++i) {
    const double drop = std::clamp(std::min(i, 93 - i) / 28., 0., 1.);
    p.paddle.y = 1. - .42 * drop;
    const auto v = m.compressionVelocity;
    step(m, p, 0, {});
    assert(valid(m));
    assert(m.compressionVelocity - v <= 9.81 * Dt + 1e-9);
    assert(m.compressionVelocity - v >= -23. * Dt - 1e-9);
    if (i == 62) {
      assert(!m.strokeTicks && m.recoveringGrip);
      assert(m.compression > .07 && m.stanceWidth > .63);
      std::printf("low return hold %.3f mm, stance %.3f m\n", m.compression * 1000, m.stanceWidth);
    }
  }
  assert(!m.recoveringGrip && m.compression < .001 && m.stanceWidth < .58);
}

void openingDip() {
  for (int side : {0, 1}) {
    const double s = side ? -1. : 1.;
    auto p = athlete(s * 1.72);
    p.paddle = {.31 * s, 1., 1.37 * s};
    Motion m{};
    const Vec3 target{.17 * s, .856, 1.34 * s};
    for (int age = 1; age <= 6; ++age) {
      m.strokeTicks = 56 - age;
      const auto next = reach(m, p, side, target);
      assert(next.reachable == (age == 6));
      assert(reach(m, p, side, next.closest).reachable);
      assert(next.closest.y < p.paddle.y);
      if (age < 6) assert(p.paddle.y - next.closest.y <= .009 * age + 1e-9);
      p.paddle = next.closest;
    }
    // Outside the wrist roll band, an equally low or lower pickup
    // should retain its full vertical target from the first tick.
    p = athlete(2.25 * s);
    p.paddle = {.31 * s, 1., 1.9 * s};
    m.strokeTicks = 55;
    const auto free = reach(m, p, side, {.17 * s, .79, 1.87 * s});
    assert(free.reachable && std::abs(free.closest.y - .79) < 1e-10);
  }
}

void guardRelease() {
  for (int side : {0, 1}) {
    const double s = side ? -1. : 1.;
    auto p = athlete(s * 1.72);
    p.paddle = {-.32 * s, .86, 1.42 * s};
    Motion m{};
    const Vec3 guard{.31 * s, 1., 1.37 * s};
    m.strokeTicks = 22;
    const auto first = reach(m, p, side, guard);
    assert(!first.reachable && !first.obstructed);
    assert(std::abs(first.closest.x - p.paddle.x) < .01);
    assert(reach(m, p, side, first.closest).reachable);
    Vec3 offset = guard;
    offset.x += .001 * s;
    for (; m.strokeTicks > 8; --m.strokeTicks) {
      const auto a = reach(m, p, side, guard).closest;
      const auto b = reach(m, p, side, offset).closest;
      assert(std::hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .001001);
      assert(reach(m, p, side, b).reachable);
    }
    p.paddle = guard;
    m.strokeTicks = 22;
    assert(reach(m, p, side, offset).reachable);
    m.strokeTicks = 8;
    const auto final = reach(m, p, side, guard);
    assert(final.reachable && std::abs(final.closest.x - guard.x) < 1e-9);
  }
}

void lowPickup() {
  auto p = athlete(1.61);
  Motion m{};
  m.strokeTicks = 32;
  p.paddle = {.24, .90, 1.32};
  const auto r = reach(m, p, 0, {0., .54, 1.51});
  assert(r.obstructed && r.bodyLimited);
  assert(r.closest.y >= .847 - 1e-10 && p.position.z - r.closest.z >= .228 - 1e-10);
  assert(reach(m, p, 0, r.closest).reachable);
  p.position.z = 2.1;
  p.paddle = {.24, .90, 1.74};
  const auto deep = reach(m, p, 0, {.28, .62, 1.78});
  assert(std::abs(deep.closest.y - .76) < 1e-10);
}

void lowRecovery() {
  auto p = athlete();
  p.paddle = {.1, .60, 1.98};
  Motion m{};
  m.strokeTicks = 16;
  for (int i = 0; i < 50; ++i) {
    const auto next = reach(m, p, 0, {.1, 1, 1.75}).closest;
    auto& a = p.paddle;
    const double dy = next.y - a.y, dz = next.z - a.z;
    const double speed = std::hypot(dy, dz);
    const double k = speed > 0 ? std::min(1., 3 * Dt / speed) : 1.;
    a = {.1, a.y + dy * k, a.z + dz * k};
    const double need = .228 - 1.5 * std::max(0., .76 - a.y);
    assert(p.position.z - a.z >= need - 1e-8);
    step(m, p, 0, {});
  }
  assert(std::abs(p.paddle.y - 1.) < 1e-8);
}

void crossBodyRecovery() {
  auto p = athlete();
  p.paddle = {-.38, .97, 2.05};
  Motion m{};
  m.strokeTicks = 23;
  const Vec3 target{.31, 1, 1.65};
  double error = 0;
  for (int i = 0; i < 72; ++i) {
    const auto next = reach(m, p, 0, target).closest;
    auto& a = p.paddle;
    const double dx = next.x - a.x, dy = next.y - a.y, dz = next.z - a.z;
    const double speed = std::hypot(dx, dy, dz);
    const double k = speed > 0 ? std::min(1., 3 * Dt / speed) : 1.;
    a = {a.x + dx * k, a.y + dy * k, a.z + dz * k};
    const double required = .228 - 1.65 * std::max(0., std::abs(a.x) - .19);
    error = std::max(error, required - (p.position.z - a.z));
    step(m, p, 0, {});
  }
  assert(!m.recoveringGrip && error < 1e-8 && std::abs(p.paddle.x - target.x) < .001);
  std::printf("body clearance path deficit %.3f mm\n", error * 1000);
}

void closeServe() {
  for (int side : {0, 1}) {
    const double sign = side ? -1. : 1.;
    auto p = athlete(sign * 1.61);
    Motion m{};
    const Vec3 toss{-.16 * sign, 1.105, sign * 1.566};
    for (int age = 0; age <= 104; ++age) {
      InputCommand input{};
      input.serve = age == 0;
      step(m, p, side, input);
      p.paddle = toss;
      const auto r = reach(m, p, side, toss);
      assert(r.bodyLimited == (age > 103));
      if (age <= 103) assert(r.reachable && r.closest.z == toss.z);
      assert(!reach(m, p, side, {0, 1., 0}).reachable);
    }
  }
}

void leaningClearance() {
  auto p = athlete();
  p.paddle = {0, .8, 1.65};
  Motion m{};
  m.strokeTicks = 25;
  m.shiftVelocity = .4;
  const Vec3 request{0, .8, 1.95};
  auto gap = [&] { return p.position.z - reach(m, p, 0, request).closest.z; };
  const double initial = gap();
  m.shiftVelocity = 0;
  const double neutral = gap();
  assert(std::abs(initial - neutral - .006) < 1e-10);
  m.shiftVelocity = -.4;
  assert(gap() == neutral);
  m.forwardShift = .078;
  m.shiftVelocity = .21;
  assert(std::abs(gap() - neutral - .048) < 1e-10);
}

void routeStability(bool corner) {
  double peakChange = 0;
  unsigned seed = 193;
  auto unit = [&]() {
    seed = seed * 1664525u + 1013904223u;
    return (seed >> 8) / 16777216.;
  };
  int count = 0;
  for (int i = 0; i < 10000; ++i) {
    auto p = athlete(1.61 + unit() * .4);
    p.position.x = 3 * unit() - 1.5;
    if (std::abs(p.position.x) >= 1.0025) p.position.z = .55 + unit() * 1.3;
    Motion m{};
    m.balance = .28 + .72 * unit();
    m.rightLoad = .06 + .88 * unit();
    m.forwardShift = -.055 + .135 * unit();
    m.compression = .15 * unit();
    if (corner) {
      p.position.x = .90 + unit() * .13;
      p.position.z = p.position.x >= 1.0025 ? 1.24 + unit() * .42 : 1.61 + unit() * .01;
      m.shiftVelocity = -.2 + unit() * 1.5;
    }
    m.strokeTicks = 25;
    p.paddle = {p.position.x + unit() - .5, .45 + unit() * .9, p.position.z - .45 + unit() * .75};
    const Vec3 aim = corner
        ? Vec3{.66 + unit() * .165, .48 + unit() * .28, 1.25 + unit() * .31}
        : Vec3{p.position.x - 1 + unit() * 2, .1 + unit() * 2, p.position.z - .9 + unit() * 1.5};
    auto mirror = [](Vec3 v) { return Vec3{-v.x, v.y, -v.z}; };
    const auto r = reach(m, p, 0, aim);
    // Table and torso routing must retain room to roll the handle.
    const double span = std::hypot(r.closest.x - p.position.x - .192,
                                   r.closest.y - (1.28 - m.compression + m.lift),
                                   r.closest.z - (p.position.z - .15 - m.forwardShift));
    assert(span + .13 <= 1.18 + 1e-10);
    // Compare the first actual 240 Hz blade displacement, as the
    // controller limits how far it moves toward the proposed target.
    auto firstStep = [&](Vec3 v) {
      const double x = v.x - p.paddle.x, y = v.y - p.paddle.y, z = v.z - p.paddle.z;
      const double length = std::hypot(x, y, z);
      const double k = length > 8.5 * Dt ? 8.5 * Dt / length : 1.;
      return Vec3{k * x, k * y, k * z};
    };
    const auto a = firstStep(r.closest);
    const auto b = firstStep(reach(m, p, 0, {aim.x + .001, aim.y, aim.z}).closest);
    peakChange = std::max(peakChange, std::hypot(b.x - a.x, b.y - a.y, b.z - a.z));
    const auto q = reach(m, p, 0, r.closest);
    assert(q.reachable);
    assert(std::hypot(q.closest.x - r.closest.x, q.closest.y - r.closest.y,
                      q.closest.z - r.closest.z) < 1e-8);
    p.position = mirror(p.position);
    p.paddle = mirror(p.paddle);
    const auto far = reach(m, p, 1, mirror(aim));
    assert(far.closest.x == -r.closest.x && far.closest.y == r.closest.y &&
           far.closest.z == -r.closest.z && far.bodyLimited == r.bodyLimited);
    if (r.bodyLimited) ++count;
  }
  assert(count > 1000);
  assert(peakChange < .005);
  std::printf("10000 mirrored active routes, %d body limited, peak step change %.3f mm\n",
              count, 1000 * peakChange);
}

void bodyClearance() {
  const auto p = athlete();
  const auto r = reach({}, p, 0, {-.154, .952, 2.046});
  assert(!r.reachable && r.bodyLimited && !r.obstructed);
  assert(r.closest.z <= 1.8 && reach({}, p, 0, r.closest).reachable);
  const auto far = reach({}, athlete(-2), 1, {.154, .952, -2.046});
  assert(far.closest.z == -r.closest.z && far.bodyLimited);
  assert(reach({}, p, 0, {.55, 1., 2.02}).reachable);
  std::printf("body clearance %.3f m\n", p.position.z - r.closest.z);
}

void reachGrid() {
  const Motion m{};
  const auto p = athlete(1.61);
  int samples = 0, blocked = 0;
  for (int i = -10; i <= 10; ++i) {
    for (int j = 2; j <= 20; ++j) {
      for (int k = 5; k <= 20; ++k) {
        const Vec3 v{i * .1, j * .1, k * .1};
        const auto r = reach(m, p, 0, v);
        const auto far = reach(m, athlete(-1.61), 1, {-v.x, v.y, -v.z});
        assert(r.reachable == far.reachable && r.obstructed == far.obstructed);
        assert(r.closest.x == -far.closest.x && r.closest.z == -far.closest.z);
        assert(r.closest.y >= .76 || std::abs(r.closest.x) >= .7625 || r.closest.z >= 1.37);
        assert(reach(m, p, 0, r.closest).reachable);
        if (r.obstructed) ++blocked;
        ++samples;
      }
    }
  }
  assert(reach(m, p, 0, {0, .76, 1}).reachable);
  assert(reach(m, p, 0, {0, .6, 1.38}).reachable);
  assert(reach(m, p, 0, {0, .6, 1.36}).obstructed);
  auto wide = p;
  wide.position.x = .9;
  assert(reach(m, wide, 0, {.85, .6, 1.2}).reachable);
  assert(reach(m, wide, 0, {.55, .6, 1.2}).obstructed);
  std::printf("reach grid %d mirrored pairs, %d clipped per side\n", samples, blocked);
}

void cuesAndReach() {
  PlayerState p = athlete();
  Motion m{};
  for (int i = 0; i < 36; ++i) {
    step(m, p, 0, {}, i == 0);
    assert(m.gait == Gait::split);
  }
  step(m, p, 0, {});
  assert(m.gait == Gait::ready);
  InputCommand hit{};
  hit.swing = true;
  hit.moveZ = std::numeric_limits<double>::quiet_NaN();
  step(m, p, 0, hit, true);
  assert(m.strokeTicks && !m.splitTicks && p.position.z == 2);
  assert(reach(m, p, 0, {.4, 1, 1.5}).reachable);
  const auto wide = reach(m, p, 0, {2, 1, 1.5});
  assert(!wide.reachable && wide.closest.x < 1);
  assert(std::abs(reach(m, p, 0, wide.closest).effort - 1) < 1e-12);
  assert(!reach(m, p, 0, {0, 1, 2.7}).reachable);
}
} // namespace

int main() {
  sprint();
  targets();
  retarget();
  aroundTable();
  depthPush();
  depthRelease();
  depthTurn();
  reversalBudget();
  loadedCuts();
  lateralPlant();
  canceledCuts();
  supportAtStop();
  reversal();
  pursuit();
  laneEntry();
  cornerPrecision();
  boundarySteering();
  analogStability();
  weightTransfer();
  splitFlight();
  pelvisResponse();
  pressureConservation();
  shoulderTurn();
  strokeReserve();
  counterExchange();
  stepIntoStroke();
  longitudinalLoad();
  rapidReturns();
  plantedStroke();
  retreatAndPlant();
  missingData();
  midStepReplay();
  forecastTiming();
  gripReach();
  edgeContinuity();
  lowStance();
  openingDip();
  guardRelease();
  lowPickup();
  lowRecovery();
  crossBodyRecovery();
  closeServe();
  leaningClearance();
  routeStability(false);
  routeStability(true);
  bodyClearance();
  reachGrid();
  cuesAndReach();
}
