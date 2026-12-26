#pragma once

#include "contracts/studio.hpp"

namespace tt::biomech {

enum class Gait { ready, split, shuffle, crossover, brake };
enum class Support { both, left, right, flight };

// One per athlete. Copy alongside the snapshot for rollback and replay.
// Position lives in PlayerState. All vectors are in world axes.
struct Motion {
  Vec3 velocity{};
  Vec3 acceleration{};
  Vec3 driveRequest{};   // filtered desired velocity, included in rollback
  Gait gait{};
  Support support{};       // primary load-bearing foot
  double stepPhase{};      // [0, 1) within one support interval
  double balance{1};      // 0..1 control available to the stroke
  double rightLoad{.5};   // anatomical right, including on the far side
  double forefootLoad{.56}; // toe-side fraction of vertical support when grounded
  double forwardShift{};    // shoulder-centre displacement toward net (m)
  double shiftVelocity{};   // shoulder travel relative to the root (m/s)
  double compression{};   // metres below neutral pelvis height
  double compressionVelocity{}; // downward speed relative to the neutral stance (m/s)
  double stanceWidth{.57}; // target separation of foot centres in metres
  int plantTicks{};        // loaded stance retained through a crossover stop
  double lift{};          // ballistic vertical displacement during flight (m)
  bool airborne{};        // no ground force or weight on either foot
  int splitTicks{};
  int strokeTicks{};       // remaining ticks including toss preparation
  double strokeDrive{};    // forward commitment latched independently of blade side
  double stepIn{};         // approach carried into a short stroke, 0..1
  double strokeLoad{};     // signed load amplitude latched at commitment
  bool service{};          // determines when a return may interrupt recovery
  bool recoveringGrip{};  // blade still clearing the torso after weight recovery
  double depthPlant{};    // retained support after braking along the table, 0..1
};

// Use before committing an external checkpoint. Invalid controller state
// resets to neutral on step without discarding a valid world root.
bool valid(const Motion&) noexcept;

// Fractions of total ground load. A flight tick has four zeros. These
// are relative weights for consumers, not forces or bone transforms.
struct Pressure {
  double leftHeel{}, leftToe{}, rightHeel{}, rightToe{};
};

Pressure pressure(const Motion&) noexcept;

// side 0 near (+Z), 1 far (-Z). Call once per fixed tick.
// On opponent impact pass splitCue for one tick. Never modifies paddle or rotation.
void step(Motion&, PlayerState&, int side, const InputCommand&, bool splitCue = false) noexcept;

// World-space root target for CPU players / assisted practice. Preserves
// stroke controls. Recompute each tick until the target is reached.
InputCommand track(const Motion&, const PlayerState&, int side, Vec3 target,
                   InputCommand = {}) noexcept;

struct Reach {
  Vec3 closest{};    // constrained centre after reach and body clearance
  double effort{};   // ellipsoid radius fraction, >1 means unreachable
  bool reachable{};
  bool obstructed{}; // clipped at the tabletop or limited by edge clearance
  bool bodyLimited{}; // deflected to keep the blade in front of the torso
};

Reach reach(const Motion&, const PlayerState&, int side, Vec3 requested) noexcept;

struct ReachWindow {
  int first{-1}, last{-1}; // inclusive offsets in ticks, both -1 on a miss
};

// Evaluate a caller's predicted paddle centres, one per tick starting now.
// Reports only the first continuous opportunity. Approach a fixed stance on
// copied state, retaining active strokes and split steps. No new input cues.
ReachWindow forecast(Motion, PlayerState, int side, Vec3 stance,
                     const Vec3* centres, int count) noexcept;

} // namespace tt::biomech
