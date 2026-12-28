// Optional integration probe. Requires the complete engine and match adapters.
#include "engine/engine.hpp"

#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <tuple>

using namespace tt;

namespace {
auto pose(const biomech::Motion& m) {
  return std::make_tuple(m.velocity.x, m.velocity.z, m.acceleration.x, m.acceleration.z,
                         m.driveRequest.x, m.driveRequest.z, m.gait, m.support, m.stepPhase,
                         m.balance, m.rightLoad, m.forefootLoad, m.forwardShift, m.shiftVelocity,
                         m.compression, m.compressionVelocity, m.stanceWidth, m.plantTicks, m.depthPlant,
                         m.lift, m.airborne, m.splitTicks, m.strokeTicks, m.strokeDrive,
                         m.stepIn, m.strokeLoad, m.service, m.recoveringGrip);
}

engine::Checkpoint advance(engine::Simulation& sim) {
  auto result = sim.frame(4166667, [](unsigned tick) {
    InputCommand command{};
    command.serve = tick == 1;
    command.swing = tick >= 105 && tick <= 237 && (tick - 105) % 33 == 0;
    command.power = .55;
    command.moveX = tick > 260 && tick <= 400 ? 1 : 0;
    return command;
  }, [](const Snapshot&, const Events&) {});
  assert(result.steps == 1);
  return sim.save();
}
// A close serve places the release relative to the end line. Moving
// the prescribed blade forward can accidentally hit the descending
// toss during preparation, or lose the intended service contact.
void approachServe() {
  unsigned cases = 0;
  int maxPlant = 0;
  for (int approach : {0, 28, 56, 112}) {
    for (int lateral : {-1, 0, 1}) {
      for (int settle : {0, 80}) {
        for (double power : {0., .5, 1.}) {
          Snapshot s{};
          engine::Components c{};
          engine::initialize(s, c, 0);
          const int input = approach + settle + 1;
          int release = -1, first = -1;
          // The engine latches a single request until the server is
          // stationary inside the service zone. Time the toss from
          // its emitted event and bound both delays independently.
          for (int t = 1; t <= input + Hz + 103 && first < 0; ++t) {
            InputCommand command{};
            if (t <= approach) {
              command.moveX = lateral;
              command.moveZ = -1;
            }
            command.serve = t == input;
            command.power = command.serve ? power : 0.;
            Events ev{};
            assert(engine::tick(s, c, command, ev));
            for (int i = 0; i < ev.count; ++i) {
              const auto& event = ev.items[i];
              if (event.kind == Kind::serve) {
                assert(release < 0 && !event.side && t >= input);
                release = t;
              }
              if (event.kind == Kind::paddle && !event.side && first < 0) {
                assert(release >= input);
                first = t - release;
              }
            }
          }
          assert(release >= input && release - input <= Hz);
          if (release - input > maxPlant) maxPlant = release - input;
          assert(first == 95);
          ++cases;
        }
      }
    }
  }
  std::printf("%u approach serves at age 95, maximum plant %d ticks\n", cases, maxPlant);
}

// Transform the handle centre used by the skinned hand from blade space.
Vec3 grip(const PlayerState& p) {
  const auto& q = p.rotation;
  return {p.paddle.x - .26 * (q.x * q.y - q.w * q.z),
          p.paddle.y - .13 * (1 - 2 * (q.x * q.x + q.z * q.z)),
          p.paddle.z - .26 * (q.y * q.z + q.w * q.x)};
}

// Close successive swings while stepping diagonally into a backhand.
// Measure the actual grip AFTER the core has turned the wrist. Checking
// just the requested blade centre misses the late roll on the next swing.
void runningBackhand() {
  Snapshot s{};
  engine::Components c{};
  engine::initialize(s, c, 0);
  double peak = 0, across = 0;
  int contacts = 0;
  for (int t = 1; t <= 420; ++t) {
    InputCommand cmd{};
    cmd.serve = t == 1;
    cmd.power = cmd.serve ? .2128 : .238;
    cmd.spin = cmd.serve ? -.55 : .26;
    cmd.aimX = .75;
    cmd.moveX = t > 305 ? 1 : 0;
    cmd.moveZ = t > 280 ? -1 : 0;
    cmd.swing = t >= 280 && (t - 280) % 34 == 0;
    Events events{};
    assert(engine::tick(s, c, cmd, events));
    if (t < 280) continue;
    const auto& m = c.motion[0];
    const auto& p = s.players[0];
    const auto hand = grip(p);
    const double span = std::hypot(hand.x - p.position.x - .192,
                                   hand.y - (1.28 - m.compression + m.lift),
                                   hand.z - (p.position.z - .15 - m.forwardShift));
    peak = std::max(peak, span);
    across = std::max(across, p.position.x - hand.x);
    for (int i = 0; i < events.count; ++i)
      contacts += events.items[i].kind == Kind::paddle && !events.items[i].side;
  }
  std::printf("running backhand %.3f m across, grip span %.6f m, %d contacts\n",
              across, peak, contacts);
  assert(contacts > 0 && across > .85 && peak <= 1.18 + 1e-9);
}

// Probe actual game commands, including a successful short receive,
// a late miss, and both directions of travel under a turning wrist.
void returnContinuity() {
  auto delta = [](Vec3 a, Vec3 b) { return Vec3{a.x - b.x, a.y - b.y, a.z - b.z}; };
  auto speed = [](Vec3 d) { return std::hypot(d.x, d.y, d.z) * Hz; };
  double hand = 0, change = 0, guard = 0, root = 0;
  int samples = 0, hits = 0;
  for (int dir : {-1, 1}) {
    for (int duration : {25, 75, 100}) {
      for (int swing : {374, 384, 408, 418, 424, 456, 480, 492, 500}) {
        for (int retreat : {0, 1}) {
          Snapshot s{};
          engine::Components c{};
          engine::initialize(s, c, 0);
          Vec3 previous{};
          for (int t = 1; t <= swing + 60; ++t) {
            InputCommand cmd{};
            cmd.moveX = t > 300 && t <= 300 + duration ? dir : 0;
            cmd.moveZ = t > 160 && t <= 270 ? -1 : t > 405 && t < 480 ? retreat : 0;
            cmd.serve = t == 1;
            cmd.swing = t == swing;
            cmd.power = cmd.serve ? .2128 : cmd.swing ? .238 : 0;
            cmd.spin = cmd.swing ? .26 : 0;
            const auto before = s.players[0];
            Events ev{};
            assert(engine::tick(s, c, cmd, ev));
            const auto& p = s.players[0];
            const auto movement = delta(grip(p), grip(before));
            if (t >= swing && s.phase == Phase::rally) {
              ++samples;
              const auto current = speed(movement);
              assert(std::isfinite(current));
              hand = std::max(hand, current);
              change = std::max(change, speed(delta(movement, previous)));
              root = std::max(root, speed(delta(p.position, before.position)));
              if (t >= swing + 33) guard = std::max(guard, current);
              for (int i = 0; i < ev.count; ++i)
                hits += ev.items[i].kind == Kind::paddle && !ev.items[i].side;
            }
            previous = movement;
          }
        }
      }
    }
  }
  std::printf("108 drives, %d rally samples, %d hits, hand %.3f, change %.3f, guard %.3f, root %.3f m/s\n",
              samples, hits, hand, change, guard, root);
  assert(samples > 4500 && hits > 0);
  assert(hand < 13 && change < 12 && guard < 9 && root < 4.5);
}
} // namespace

int main() {
  approachServe();
  runningBackhand();
  returnContinuity();
  engine::Simulation live;
  int returns = 0, flights = 0, plants = 0;
  for (unsigned tick = 1; tick <= 640; ++tick) {
    const auto previous = live.save();
    const auto now = advance(live);
    assert(now.current.tick == tick);
    const auto& c = now.components;
    if (c.stroke[0].age == 2) {
      ++returns;
      assert(c.motion[0].strokeTicks == 55 && !c.motion[0].service);
    }
    engine::Simulation restored;
    assert(restored.restore(previous));
    const auto replay = advance(restored);
    for (int side = 0; side < 2; ++side) {
      const auto& motion = c.motion[side];
      assert(biomech::valid(motion));
      flights += motion.airborne;
      plants += motion.plantTicks > 0;
      assert(pose(motion) == pose(replay.components.motion[side]));
      const auto& a = now.current.players[side];
      const auto& b = replay.current.players[side];
      assert(a.position.x == b.position.x && a.position.z == b.position.z);
      assert(a.paddle.x == b.paddle.x && a.paddle.y == b.paddle.y && a.paddle.z == b.paddle.z);
    }
  }
  std::printf("640 restores, %d returns, %d flight ticks, %d plant ticks\n",
              returns, flights, plants);
  assert(returns == 5 && flights && plants);
}
