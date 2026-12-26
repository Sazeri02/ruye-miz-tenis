// Optional integration probe. Requires the complete engine and match adapters.
#include "engine/engine.hpp"

#include <cassert>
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
} // namespace

int main() {
  approachServe();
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
