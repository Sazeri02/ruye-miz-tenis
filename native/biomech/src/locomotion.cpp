#include "biomech/locomotion.hpp"

#include <algorithm>
#include <cmath>

namespace tt::biomech {
namespace {
constexpr double lateral = 4.2;
constexpr double toward = 3.15;
constexpr double retreat = 2.65;
constexpr double drive = 10.8;
constexpr double braking = 14.0;
constexpr double width = 3.0;
constexpr double endLine = 1.37 + .24;
constexpr double depth = 5.2;
constexpr double sideline = .7625 + .24;
constexpr double sideDepth = .55;
constexpr double gravity = 9.81;
constexpr double extension = 23.;
constexpr int splitDuration = 36;
constexpr int strokeDuration = 56;
// Match the core's return and service poses (elapsed ticks at impact).
constexpr int returnImpact = 17;
constexpr int serviceImpact = 95;
// The engine accepts another return after 33 action ticks, or after
// service ages 0..103. Weight recovery can last beyond the action.
constexpr int serviceDuration = strokeDuration + serviceImpact - returnImpact;
constexpr int returnRecovery = strokeDuration - 33;
constexpr int serviceRecovery = serviceDuration - 104;
constexpr int plantDuration = 48;
constexpr double crossoverExit = 2.15;
constexpr double pushOff = .65; // m/s, a committed new step
constexpr int landing = 10;
constexpr int flight = 16;
constexpr int liftOff = landing + flight;
// Velocity over the interval just before the first ballistic sample.
constexpr double launch = -.5 * gravity * Dt * (flight + 1);

double sign(int side) { return side == 0 ? 1.0 : -1.0; }
double square(double x) { return x * x; }
double norm(double x, double z) { return std::sqrt(square(x) + square(z)); }
double finite(double x, double fallback = 0) { return std::isfinite(x) ? x : fallback; }

// Squared cosine for opposing headings. Fade out near rest and for
// small corrections so release and precise positioning stay responsive.
double cutWeight(Vec3 a, Vec3 b) {
  const double dot = a.x * b.x + a.z * b.z;
  if (dot >= 0) return 0;
  const double aa = std::max(square(pushOff), square(a.x) + square(a.z));
  const double bb = std::max(square(pushOff), square(b.x) + square(b.z));
  return std::min(1., square(dot) / (aa * bb));
}

Vec3 bound(Vec3 p, double s) {
  const double x = std::clamp(finite(p.x), -width, width);
  const double front = std::abs(x) >= sideline ? sideDepth : endLine;
  return {x, 0, s * std::clamp(finite(p.z, s * 2) * s, front, depth)};
}

// Reserve braking distance for the next change of intent. Each axis gets
// less than 1/sqrt(2) of total deceleration so diagonal stops remain feasible.
double approach(double distance, double a = .62 * braking) {
  return std::copysign(std::sqrt(square(a * Dt) + 2 * a * std::abs(distance))
                       - a * Dt, distance);
}

double constrain(double speed, double pos, double lo, double hi) {
  return std::clamp(speed, approach(lo - pos), approach(hi - pos));
}

// The legal floor is the union of three rectangles. In the overlap,
// change corridor only when the current momentum permits a safe stop.
struct Court {
  double left{-width}, right{width}, front{endLine};
};

Court corridor(Vec3 p, Vec3 velocity, Vec3 request, double s) {
  const double x = std::abs(p.x);
  if (x < sideline) return {};
  const Court side = p.x > 0 ? Court{sideline, width, sideDepth}
                             : Court{-width, -sideline, sideDepth};
  if (s * p.z < endLine) return side;
  const double inward = p.x > 0 ? -velocity.x : velocity.x;
  const double brakeX = std::max(0., inward - approach(x - sideline));
  const double brakeZ = std::max(0., -s * velocity.z - approach(s * p.z - endLine));
  if (brakeX > 0 || brakeZ > 0) return brakeZ > brakeX ? side : Court{};
  // A tiny correction toward the inside edge must not block a forward
  // step right on the corner. Prefer the larger requested component.
  const bool cutAcross = request.x * p.x < 0 && std::abs(request.x) > std::abs(request.z);
  if (request.z * s >= 0 || (x < sideline + .01 && cutAcross)) return {};
  return side;
}

// Bound a cross-body reach from the racket-side shoulder. The rig has
// a 192 mm shoulder offset and a 130 mm blade-to-palm distance. Reserve
// the latter in every direction as the core rolls the wrist after reach().
// Shoulder height above the stance centre and combined torso/arm travel
// are tuning choices in metres.
double gripLimit(double shoulderX, Vec3 d) {
  constexpr double shoulderY = .18;
  constexpr double radius = 1.18 - .13;
  if (square(d.x - shoulderX) + square(d.y - shoulderY) + square(d.z) <= square(radius))
    return 1.;

  // The ray starts inside the sphere. Solve |t*d - shoulder| = radius
  // for its exit fraction. Keeping the same direction lets tableLimit
  // check the full remaining path without a sideways jump.
  const double reserve = square(radius) - square(shoulderX) - square(shoulderY);
  const double dot = shoulderX * d.x + shoulderY * d.y;
  const double length2 = square(d.x) + square(d.y) + square(d.z);
  return (dot + std::sqrt(square(dot) + reserve * length2)) / length2;
}

// Allow a low reach to extend gradually as it clears an edge. A binary
// ray-box test lets a nearly tangent ray jump the entire length of the
// forearm the instant it misses the box. For each ray point below the
// top, cap further travel at seven times its horizontal clearance.
// Zero clearance therefore still blocks the ray at the first overlap.
double tableLimit(Vec3 origin, Vec3 delta, double limit) {
  if (delta.y >= 0) return limit;
  const double top = (.76 - origin.y) / delta.y;
  if (top >= limit) return limit;
  constexpr double w = .7625, l = 1.37;
  const double scale = 7 / std::sqrt(square(delta.x) + square(delta.y) + square(delta.z));
  double cap = limit;
  auto sample = [&](double t) {
    if (t < top || t >= cap) return;
    const double x = std::abs(origin.x + delta.x * t) - w;
    const double z = std::abs(origin.z + delta.z * t) - l;
    cap = std::min(cap, t + scale * std::max({0., x, z}));
  };
  // Clearance is the maximum of five linear functions. Its travel
  // bound is piecewise linear, so only the breakpoints and top matter.
  sample(top);
  for (const double sx : {-1., 1.}) {
    if (delta.x != 0) sample((sx * w - origin.x) / delta.x);
    if (delta.z != 0) sample((sx * l - origin.z) / delta.z);
    for (const double sz : {-1., 1.}) {
      const double slope = sx * delta.x - sz * delta.z;
      if (slope != 0) sample((w - l - sx * origin.x + sz * origin.z) / slope);
    }
  }
  return cap + 1e-12 < limit ? cap * (1 - 1e-12) : limit;
}

// During preparation, load the side the blade started on. Transfer to
// the opposite foot through contact, then ease back toward shared support.
double strokeBias(const Motion& m) {
  if (!m.strokeTicks) return 0;
  const int age = strokeDuration - m.strokeTicks;
  if (age < 0) return m.strokeLoad * .35;
  const double transfer = std::clamp((age - (returnImpact - 9)) / 15., 0., 1.);
  const double recovery = std::min(1., m.strokeTicks / 24.);
  return m.strokeLoad * (1 - 2 * transfer) * recovery;
}

// Resolve weight transfer in the athlete frame. A contact can span
// changes of gait. Only the cadence changes at the crossover threshold.
double supportBias(Motion& m, double s) {
  const double speed = norm(m.velocity.x, m.velocity.z);
  if (m.gait == Gait::split || m.gait == Gait::ready || speed < .15) {
    m.support = m.airborne ? Support::flight : Support::both;
    m.stepPhase = 0;
    return 0;
  }
  // If braking will bring both feet down within 30 ms, finish the
  // present interval without scheduling a transient opposite plant.
  const double along = (m.acceleration.x * m.velocity.x + m.acceleration.z * m.velocity.z) / speed;
  const bool settling = speed + .03 * along < .15;
  if (m.support == Support::both && settling) return 0;
  if (m.support == Support::both || m.support == Support::flight) {
    // At the end of a depth reversal, push from the foot already
    // carrying the load. Keep the opposite-foot rule for lateral cuts.
    if (std::abs(m.velocity.x) <= .1 && std::abs(m.rightLoad - .5) > .05) {
      m.support = m.rightLoad > .5 ? Support::right : Support::left;
    } else {
      const double push = std::abs(m.velocity.x) > .1 ? m.velocity.x : m.velocity.z;
      m.support = s * push > 0 ? Support::left : Support::right;
    }
  }
  const bool crossing = m.gait == Gait::crossover;
  const double cadence = crossing ? 4.8 + .42 * speed : 2.4 + 1.05 * speed;
  m.stepPhase += cadence * Dt;
  if (m.stepPhase >= 1) {
    if (settling) {
      m.stepPhase = 0;
      m.support = Support::both;
      return 0;
    }
    m.stepPhase -= 1;
    m.support = m.support == Support::left ? Support::right : Support::left;
  }
  const double pulse = 4 * m.stepPhase * (1 - m.stepPhase);
  const double transfer = std::min(1., speed / 1.2) * (crossing ? .43 : .35);
  return (m.support == Support::right ? 1 : -1) * transfer * pulse;
}

// Retain the outside-foot plant through a lateral stop. Use the same
// timer for shuffle and crossover, then unload on a new push or split.
double lateralPlant(Motion& m, double previous, bool stopping) {
  const double speed = std::abs(m.velocity.x);
  if (m.splitTicks || (!stopping && speed > pushOff)) m.plantTicks = 0;
  else if (stopping && speed < crossoverExit && previous * m.acceleration.x < 0) {
    // Grade the hold by incoming speed and braking force. A small
    // trim across the gait threshold alone carries no extra load.
    constexpr double shuffle = 1.35;
    const double incoming = std::clamp((std::abs(previous) - shuffle) / (crossoverExit - shuffle), 0., 1.);
    const double force = std::clamp((std::abs(m.acceleration.x) / braking - .4) / .4, 0., 1.);
    const int duration = int(plantDuration * incoming * force + .5);
    m.plantTicks = std::max(m.plantTicks, duration);
  }
  return std::min(1., m.plantTicks / 16.);
}
} // namespace

bool valid(const Motion& m) noexcept {
  auto within = [](double x, double lo, double hi) { return lo <= x && x <= hi; };
  auto planar = [&](Vec3 v, double limit) {
    return v.y == 0 && within(v.x, -limit, limit) && within(v.z, -limit, limit);
  };
  // Comparisons also reject NaN. The bounds include room for roundoff
  // and transient reversal, independently of position and match state.
  return planar(m.velocity, lateral + 1e-6) && planar(m.driveRequest, lateral + 1e-6)
      && planar(m.acceleration, braking + 1e-6)
      && m.gait >= Gait::ready && m.gait <= Gait::brake
      && m.support >= Support::both && m.support <= Support::flight
      && m.airborne == (m.support == Support::flight) && m.stepPhase >= 0 && m.stepPhase < 1
      && within(m.balance, 0, 1) && within(m.rightLoad, 0, 1) && within(m.forefootLoad, 0, 1)
      && within(m.forwardShift, -.056, .081) && within(m.shiftVelocity, -3, 3)
      && within(m.compression, -.1, .25) && within(m.compressionVelocity, -3, 3)
      && within(m.stanceWidth, .4, 1) && within(m.lift, 0, .01) && within(m.depthPlant, 0, 1)
      && within(m.plantTicks, 0, plantDuration) && within(m.splitTicks, 0, splitDuration)
      && within(m.strokeTicks, m.service ? 1 : 0, m.service ? serviceDuration : strokeDuration)
      && within(m.strokeDrive, 0, 1) && within(m.stepIn, 0, 1) && within(m.strokeLoad, -1, 1);
}

Pressure pressure(const Motion& m) noexcept {
  // Right and forefoot shares describe retained posture even in flight.
  // When supported, use the same toe/heel ratio for each planted foot.
  if (m.airborne || !valid(m)) return {};
  const double left = 1 - m.rightLoad;
  const double heel = 1 - m.forefootLoad;
  return {left * heel, left * m.forefootLoad,
          m.rightLoad * heel, m.rightLoad * m.forefootLoad};
}

InputCommand track(const Motion& m, const PlayerState& player, int side, Vec3 target,
                   InputCommand input) noexcept {
  const double s = sign(side);
  const Vec3 p = bound(player.position, s);
  if (!std::isfinite(target.x) || !std::isfinite(target.z) || !valid(m)) {
    input.moveX = input.moveZ = 0;
    return input;
  }
  Vec3 t = bound(target, s);
  // To switch flanks, retreat behind the end line before cutting across.
  if (s * p.z < endLine && (p.x * t.x < 0 || std::abs(t.x) < sideline)) {
    t.x = std::copysign(sideline + .03, p.x);
    t.z = s * (endLine + .12);
  } else if (s * t.z < endLine && (p.x * t.x < 0 || std::abs(p.x) < sideline)) {
    // Align with the end line as the lateral step clears the corner.
    // Leave up to a centimetre of clearance so an inside-edge goal
    // need not shed all lateral speed before the athlete steps in.
    const double clearance = std::min(.01, (endLine - s * t.z) * .1);
    t.x = std::copysign(std::max(std::abs(t.x), sideline + clearance), t.x);
    t.z = s * endLine;
  }
  // Follow the displacement ray in metres before converting it to axes.
  // A separate braking law per axis pulls short diagonals off course.
  const double dx = t.x - p.x;
  const double dz = t.z - p.z;
  const double distance = norm(dx, dz);
  constexpr double a = .90 * braking;
  // Extend the braking horizon by up to one tick in the final 5 mm.
  // This softens direction changes as a moving target passes the root.
  const double horizon = Dt * (1 + square(std::max(0., 1 - distance / .005)));
  const double gain = 2 * a / (std::sqrt(square(a * horizon) + 2 * a * distance) + a * horizon);
  // Use the component of velocity across that ray to redirect the push
  // when a target changes mid-stride. Taper feedback close to the target.
  const double cross = (m.velocity.x * dz - m.velocity.z * dx) / (square(distance) + .0025);
  const double vx = gain * dx - cross * dz;
  const double vz = gain * dz + cross * dx;
  input.moveX = vx / lateral;
  input.moveZ = vz / (vz * s > 0 ? retreat : toward);
  const double scale = std::max(1., norm(input.moveX, input.moveZ));
  input.moveX /= scale;
  input.moveZ /= scale;
  return input;
}

void step(Motion& m, PlayerState& player, int side, const InputCommand& input,
          bool splitCue) noexcept {
  if (!valid(m)) m = {};
  const double s = sign(side);
  const Vec3 p = bound(player.position, s);
  const double x = std::clamp(finite(input.moveX), -1., 1.);
  const double z = std::clamp(finite(input.moveZ), -1., 1.);
  const double scale = std::max(1., norm(x, z));
  // Smooth small stick fluctuations at cruising speed. A new cut,
  // release, low-speed placement and boundary braking stay immediate.
  const Vec3 raw{lateral * x / scale, 0, (s * z > 0 ? retreat : toward) * z / scale};
  const double change = norm(raw.x - m.driveRequest.x, raw.z - m.driveRequest.z);
  // Fade the filter continuously. A binary change threshold lets
  // a smoothly drifting target alternate between lag and full drive.
  const double cruise = std::clamp((norm(raw.x, raw.z) - .15) / .15, 0., 1.);
  const double smooth = std::clamp((.07 - change) / (.07 - .021), 0., 1.);
  const Vec3 v = m.velocity;
  double lag = (1 - Dt / .03) * smooth * cruise;
  // If the athlete cancels a cut before momentum changes side, let
  // the brake unload over a few ticks. Otherwise alternating directions
  // can pair a softened brake with a full push and build up speed.
  if (m.driveRequest.x * v.x + m.driveRequest.z * v.z < 0 && raw.x * v.x + raw.z * v.z > 0)
    lag = std::max(lag, .75 * cutWeight(m.driveRequest, raw));
  m.driveRequest.x = raw.x + (m.driveRequest.x - raw.x) * lag;
  m.driveRequest.z = raw.z + (m.driveRequest.z - raw.z) * lag;
  const Court court = corridor(p, v, m.driveRequest, s);
  double vx = constrain(m.driveRequest.x, p.x, court.left, court.right);
  double vz = s * constrain(s * m.driveRequest.z, s * p.z, court.front, depth);
  const double speed = norm(v.x, v.z);

  const int recovery = m.service ? serviceRecovery : returnRecovery;
  if (input.serve || (input.swing && m.strokeTicks <= recovery)) {
    m.service = input.serve;
    m.strokeTicks = m.service ? serviceDuration : strokeDuration;
    const double bladeSide = std::clamp(s * (finite(player.paddle.x, p.x) - p.x) / .18, -1., 1.);
    const double power = std::clamp(finite(input.power), 0., 1.);
    m.strokeDrive = .55 + .45 * power;
    m.strokeLoad = bladeSide * (.15 + .16 * power);
    m.stepIn = input.serve ? 0 : std::clamp(-s * v.z / 1.3, 0., 1.) * (.65 + .35 * power);
  }
  if (splitCue && speed < 1.2 && !m.strokeTicks && !m.splitTicks &&
      m.compressionVelocity >= launch - gravity * Dt * (splitDuration - liftOff) &&
      m.compressionVelocity <= launch + extension * Dt * (splitDuration - liftOff))
    m.splitTicks = splitDuration;
  if (m.strokeTicks && m.splitTicks > liftOff) m.splitTicks = 0;
  if (m.splitTicks == liftOff) {
    // Never take off into a boundary. Test that the landing velocity is
    // inside the stopping envelope after the entire unpowered interval.
    const double xLand = p.x + v.x * (flight * Dt);
    const double zLand = s * (p.z + v.z * (flight * Dt));
    if (constrain(v.x, xLand, court.left, court.right) != v.x ||
        constrain(s * v.z, zLand, court.front, depth) != s * v.z)
      m.splitTicks = landing;
  }
  m.airborne = m.splitTicks > landing && m.splitTicks <= liftOff;
  if (m.airborne) {
    vx = v.x;
    vz = v.z;
    const double t = (liftOff - m.splitTicks + 1) * Dt;
    m.lift = .5 * gravity * t * (flight * Dt - t);
    m.compressionVelocity = launch + gravity * t;
  } else {
    m.lift = 0;
  }
  const double opposition = (v.x - vx) * v.x + (v.z - vz) * v.z;
  const bool stopping = opposition > 1e-7;
  const bool drivingStroke = m.strokeTicks <= strokeDuration && m.strokeTicks > 22;
  const double support = m.splitTicks > landing ? .38 : drivingStroke ? .7 : 1.;
  // Reserve the minimum velocity change needed to stay inside both
  // stopping envelopes. Spending the whole budget on steering and then
  // clamping near a wall would exceed the acceleration limit.
  const double bx = constrain(v.x, p.x, court.left, court.right) - v.x;
  const double bz = s * constrain(v.z * s, p.z * s, court.front, depth) - v.z;
  const double dx = vx - (v.x + bx);
  const double dz = vz - (v.z + bz);
  // Spend only the part of this tick that removes incoming speed
  // at the braking rate. The rest is a push against the new heading,
  // limited by available support and balance even within a reversal.
  // Transfer pressure between toes and heels before using the full
  // depth brake. The court envelope retains priority on both axes.
  const double redirect = norm(vx - v.x, vz - v.z);
  double brakingRate = braking;
  if (stopping) {
    // Keep the depth taper on release. For an opposing request, fade
    // the transfer near rest so alternating inputs cannot build speed.
    // Blend across one tick of braking to stay continuous at neutral.
    const double counter = std::clamp((v.z < 0 ? vz : -vz) / (braking * Dt), 0., 1.);
    const double transfer = 1 - counter * std::max(0., 1 - square(speed / pushOff));
    const double reversal = transfer * std::clamp(2 * v.z * (v.z - vz), 0., square(v.z)) / square(speed);
    const double prior = v.z > 0 ? -m.acceleration.z : m.acceleration.z;
    const double available = std::clamp(prior + drive, 1., braking);
    brakingRate += (available - braking) * reversal;
    // Fade the last few ticks of braking as the depth speed settles.
    // Use a 450 m/s³ taper and retain enough drive to finish the stop.
    constexpr double taper = 450.;
    const double terminal = std::max(2., std::sqrt(2 * taper * std::abs(v.z - vz)));
    brakingRate += (std::min(brakingRate, terminal) - brakingRate) * reversal;

    // Unload the previous push before braking into a cut. Project its
    // acceleration onto the new force direction, including oblique cuts.
    const double turn = cutWeight(v, {vx, 0, vz});
    const double along = (m.acceleration.x * (vx - v.x) + m.acceleration.z * (vz - v.z)) / redirect;
    const double limit = std::clamp(drive + along, 1., braking);
    brakingRate += (std::min(brakingRate, limit) - brakingRate) * turn;
  }
  const double brakeTime = stopping
      ? std::min(Dt, opposition / (brakingRate * redirect)) : 0.;
  const double driveRate = drive * support * (.72 + .28 * m.balance);
  const double budget = brakingRate * brakeTime + driveRate * (Dt - brakeTime);
  // Solve |b + k*d|^2 = budget^2 for k in [0,1]. Both endpoints
  // satisfy the court bounds, so every interpolated velocity does too.
  const double d2 = square(dx) + square(dz);
  const double dot = bx * dx + bz * dz;
  const double free2 = std::max(0., square(budget) - square(bx) - square(bz));
  const double k = d2 + 2 * dot <= free2 || d2 == 0 ? 1.
                   : free2 == 0 ? 0. : free2 / (std::sqrt(dot * dot + d2 * free2) + dot);
  m.velocity.x = v.x + bx + dx * k;
  m.velocity.z = v.z + bz + dz * k;
  m.acceleration = {(m.velocity.x - v.x) / Dt, 0, (m.velocity.z - v.z) / Dt};
  player.position = bound({p.x + m.velocity.x * Dt, 0, p.z + m.velocity.z * Dt}, s);

  const double lateralSpeed = std::abs(m.velocity.x);
  // Hold the braking gait through a sustained slowdown. Crossing zero
  // under a live, feasible drive is a reversal, not a settled stance.
  if (m.splitTicks) m.gait = Gait::split;
  else if (stopping && speed > (m.gait == Gait::brake ? .03 : .25)
           && redirect > .045)
    m.gait = Gait::brake;
  else if (lateralSpeed > (m.gait == Gait::crossover ? crossoverExit : 2.75)) m.gait = Gait::crossover;
  else m.gait = speed > .03 || norm(m.velocity.x, m.velocity.z) > .03 || norm(vx, vz) > .03
                    ? Gait::shuffle : Gait::ready;

  // The foot opposite the direction of acceleration supplies the push.
  const double bias = supportBias(m, s) + strokeBias(m);
  const double load = std::clamp(.5 + bias - s * .40 * m.acceleration.x / drive, .06, .94);
  if (!m.airborne) m.rightLoad += (load - m.rightLoad) * Dt / .052;
  double shoulderTarget = m.forwardShift;
  // A short step toward the table carries the shoulders over the toes.
  // At braking, pressure moves forward before the torso settles back.
  if (!m.airborne) {
    const double forward = -s * m.velocity.z / toward;
    // Retain forward transfer after a short approach stops. A withdrawal
    // cancels the remaining commitment instead of adding free reach.
    if (forward < -.1) m.stepIn = 0;
    const double commit = m.stepIn * std::min(1., m.strokeTicks / 34.);
    // A counter can load the toes without a new step. Ramp through
    // preparation, drive across contact, then taper during recovery.
    const double age = strokeDuration - m.strokeTicks;
    const double attack = std::clamp((age - 3.) / (returnImpact - 3.), 0., 1.);
    const double recovery = std::clamp((m.strokeTicks - 10.) / 24., 0., 1.);
    const double press = m.strokeDrive * attack * recovery;
    const double pressure = std::clamp(.56 + .24 * forward + .22 * s * m.acceleration.z / braking
                                       + .13 * commit + .16 * press, .18, .94);
    m.forefootLoad += (pressure - m.forefootLoad) * Dt / .042;
    const double shift = .078 * forward + .038 * (m.forefootLoad - .56)
                         + .048 * commit + .032 * press;
    shoulderTarget = std::clamp(shift, -.055, .08);
  }
  // Root-relative travel has its own inertia. Carry velocity across
  // airborne transitions without applying a ground force to the root.
  constexpr double shiftAcceleration = 32.;
  const double desired = (shoulderTarget - m.forwardShift) / .057;
  const double maxChange = shiftAcceleration * Dt;
  const double next = m.shiftVelocity + std::clamp(desired - m.shiftVelocity, -maxChange, maxChange);
  m.shiftVelocity = std::clamp(next, approach(-.055 - m.forwardShift, shiftAcceleration),
                              approach(.08 - m.forwardShift, shiftAcceleration));
  m.forwardShift += m.shiftVelocity * Dt;

  const double plant = lateralPlant(m, v.x, stopping);
  const double effort = norm(m.acceleration.x, m.acceleration.z) / braking;
  // The root can be stationary while the outside foot is still loaded.
  // Reserve control for that transfer. A stroke on the same plant pays
  // the lateral cost only once, plus its forefoot commitment.
  const double lateralLoad = .32 * std::abs(m.rightLoad - .5);
  const double commitment = m.strokeTicks && !m.airborne
      ? lateralLoad + .34 * std::abs(m.forefootLoad - .56) : lateralLoad * plant;
  const double control = std::clamp(1 - .24 * effort - .28 * speed / lateral - commitment
                                    - (m.splitTicks > landing ? .18 : 0.), .28, 1.);
  m.balance += (control - m.balance) * Dt / (control < m.balance ? .058 : .125);

  // Retain knee flexion while the last step is settling. Store the
  // incoming load through braking, then unload over the next stance.
  // A fresh push or split takes over the support earlier.
  if (m.splitTicks) m.depthPlant = 0;
  else if (v.z * m.acceleration.z < 0 && std::abs(m.acceleration.z) > .5 * braking) {
    const double load = std::clamp((std::abs(v.z) - .5) / 1.65, 0., 1.);
    m.depthPlant = std::max(m.depthPlant, load);
  } else {
    const double time = speed > .2 ? .055 : .16;
    m.depthPlant = std::max(0., m.depthPlant - Dt / time);
  }
  // Use the last physical blade sample, never the desired shot.
  // Flex both legs on a low return, even after the stroke timer has
  // expired if the hand is still below guard. Keep the existing
  // vertical acceleration limits and avoid stacking two full crouches.
  const double low = !m.service && (m.strokeTicks || m.recoveringGrip)
      ? std::clamp((.96 - finite(player.paddle.y, 1.)) / .52, 0., 1.) : 0.;
  const double retreating = std::max(0., s * m.velocity.z) / retreat;
  const double stance = .57 + std::max({.16 * plant, .06 * m.depthPlant, .10 * low})
                        + .06 * retreating;
  const double preparation = m.strokeTicks > strokeDuration ? .015 : m.strokeTicks ? .034 : 0.;
  // Maintain flexion on a fast step in, even after reaching cruise
  // speed. Blend with the braking crouch instead of summing both.
  const double advancing = std::max(0., -s * m.velocity.z) / toward;
  const double moving = std::max({.043 * effort, .032 * advancing, .025 * m.depthPlant})
                        + .042 * retreating + .026 * plant;
  const double crouch = std::max(moving, .105 * low) + preparation + (m.splitTicks ? .035 : 0.);
  if (!m.airborne) {
    // Limit the vertical drop before extending against the ground.
    // Reach the takeoff velocity by the last grounded interval.
    const double gap = crouch - m.compression;
    double desiredDrop = approach(gap, gap > 0 ? extension : gravity);
    if (m.splitTicks > liftOff) {
      const double remaining = (m.splitTicks - liftOff - 1) * Dt;
      desiredDrop = std::clamp(desiredDrop, launch - gravity * remaining, launch + extension * remaining);
    }
    m.compressionVelocity += std::clamp(desiredDrop - m.compressionVelocity,
                                        -extension * Dt, gravity * Dt);
    m.compression += m.compressionVelocity * Dt;
    m.stanceWidth += (stance - m.stanceWidth) * Dt / (stance > m.stanceWidth ? .05 : .115);
  }
  if (m.plantTicks) --m.plantTicks;
  if (m.splitTicks) --m.splitTicks;
  // A long swing can leave the blade out of position even after
  // weight transfer ends. Retain routing until it returns in front.
  const bool atGuard = s * (p.z - player.paddle.z) >= .28 && finite(player.paddle.y, 1.) >= .96;
  if (m.strokeTicks || atGuard) m.recoveringGrip = false;
  if (m.strokeTicks && --m.strokeTicks == 0) {
    m.recoveringGrip = !m.service && !atGuard;
    m.strokeLoad = m.stepIn = m.strokeDrive = 0;
    m.service = false;
  }
}

Reach reach(const Motion& m, const PlayerState& player, int side, Vec3 requested) noexcept {
  const double s = sign(side);
  const Vec3 p = bound(player.position, s);
  if (!valid(m)) return {{p.x, 1.1, p.z - s * .15}, 2., false};
  const Vec3 center{p.x + s * .13 * (m.rightLoad - .5), 1.1 - m.compression + m.lift,
                    p.z - s * (.15 + m.forwardShift)};
  // Reserve 25 ms of forward lean. A tangent path that is clear
  // this tick would otherwise start inside the trunk on the next.
  const double lean = std::min(.08, m.forwardShift + .025 * std::max(0., m.shiftVelocity));
  // Keep the lower hem in the clearance model on a crouched return.
  // Where the blade drops below the tabletop at the end line, start
  // tapering early enough to keep the low reach outside the table.
  const double endHem = .76 + std::max(0., .228 + .6 * lean - .235) / 1.5;
  const double sideApproach = std::clamp((endLine - s * p.z) / 1.5, 0., .24);
  // Reaching around the end of the table needs extra room below
  // tabletop height, while a chest-high stroke keeps the same margin.
  // Blend the flank allowance over the 80 mm above the table.
  const double hem = endHem + (.84 - endHem) * sideApproach / (.08 + sideApproach);
  auto front = [&](double x, double y) {
    const double lateralGap = std::max(0., std::abs(x) - .19);
    const double room = sideApproach * std::clamp((.84 - y) / .08, 0., 1.);
    const double verticalGap = std::max({0., endHem + room - y, y - 1.34});
    return .228 + .6 * lean - 1.65 * lateralGap - 1.5 * verticalGap;
  };
  // The engine prescribes a service path relative to the toss through
  // age 103. Moving this blade forward can contact a falling toss early
  // or miss it entirely on a close serve. Keep the reach and table
  // bounds, then resume trunk clearance once returns take over.
  const bool prescribed = m.service && m.strokeTicks >= serviceRecovery;
  // Weight transfer already shifts the ray origin. The torso travel
  // allowance starts from the midline, independent of the loaded foot.
  const double shoulderX = p.x + s * .192 - center.x;
  auto project = [&](Vec3 target) -> Reach {
    const double dx = target.x - center.x;
    const double dy = target.y - center.y;
    const double dz = target.z - center.z;
    const double radius = .82 + .18 * m.balance;
    const double effort = std::sqrt(square(dx / .94) + square(dy / .81)
                                    + square(dz / (s * dz > 0 ? .34 : .83))) / radius;
    if (!std::isfinite(effort)) return {center, 2., false};
    // Keep Reach::effort as the original ellipsoid radius fraction.
    const double blade = 1 / std::max(1., effort);
    const double grip = gripLimit(shoulderX, {dx * blade, dy * blade, dz * blade});
    const double limit = blade * grip;
    const double k = tableLimit(center, {dx, dy, dz}, limit);
    bool obstructed = k < limit;
    Vec3 result{center.x + dx * k, center.y + dy * k, center.z + dz * k};
    // During returns the core rolls the wrist and raises low balls
    // near the end line. Evaluate trunk clearance at that actual
    // blade height before planning a cross-body path.
    if ((m.strokeTicks || m.recoveringGrip) && !prescribed && player.paddle.y >= .76) {
      const double depth = std::min(s * result.z, s * p.z - front(result.x - p.x, 1.));
      const double room = std::clamp((1.64 - depth) / .18, 0., 1.);
      const double minimum = .76 + .087 * room;
      if (result.y < minimum - 1e-10) {
        result.y = minimum;
        obstructed = true;
      }
    }
    // The core uses target height to turn the handle across the
    // palm. Ease the initial dip rather than commanding a full wrist
    // rotation before the blade has started to descend.
    const int age = strokeDuration - m.strokeTicks;
    bool preparing = false;
    if (!m.service && age >= 1 && age <= 5 && std::isfinite(player.paddle.y)) {
      // Away from the table the core barely turns the wrist. Give
      // that stroke its full drop rather than delaying a low pickup.
      const double inside = std::min({s * player.paddle.z, s * result.z,
                                      s * p.z - front(result.x - p.x, 1.)});
      const double extension = std::clamp((1.70 - inside) / .30, .01, 1.);
      const double limitY = std::min(center.y, std::min(1., player.paddle.y) - .009 * age / extension);
      if (result.y < limitY - 1e-10) {
        result.y = limitY;
        preparing = true;
      }
    }
    // A late cross-body swing must pass in front of the jersey. Taper
    // the clearance for a wide backswing or a high/low reach.
    const double clearance = front(result.x - p.x, result.y);
    const bool bodyLimited = !prescribed && s * (p.z - result.z) + 1e-12 < clearance;
    if (bodyLimited) {
      result.z = p.z - s * clearance;
      // A sideline reach behind the end of the table may be legal
      // until the torso constraint redirects it over the corner.
      // Shorten the same request, reapplying both constraints.
      auto clearTable = [&](Vec3 v) {
        return v.y >= .76 || tableLimit(center, {v.x - center.x, v.y - center.y,
                                                   v.z - center.z}, 1.) == 1.;
      };
      if (!clearTable(result)) {
        obstructed = true;
        auto along = [&](double t) {
          const double x = center.x + t * dx;
          const double y = center.y + t * dy;
          const double ahead = s * (p.z - center.z - t * dz);
          return Vec3{x, y, p.z - s * std::max(ahead, front(x - p.x, y))};
        };
        double lo = 0, hi = k;
        for (int i = 0; i < 20; ++i) {
          const double t = (lo + hi) * .5;
          if (clearTable(along(t))) lo = t;
          else hi = t;
        }
        result = along(lo);
      }
    }
    const bool inRange = effort <= 1 + 1e-12 && grip >= 1 - 1e-12;
    return {result, effort, inRange && !preparing && !bodyLimited && !obstructed, obstructed, bodyLimited};
  };
  Reach output = project(requested);
  const Vec3 result = output.closest;
  // The blade follows a speed-limited line toward the new target.
  // Clearance along that line is piecewise linear. Visit its four
  // main slope changes and the table height when beside the table.
  const auto from = player.paddle;
  const double x0 = from.x - p.x;
  const double z0 = s * (p.z - from.z);
  if ((m.strokeTicks || m.recoveringGrip) && !prescribed &&
      std::abs(x0) < 1.1 && z0 > -.4 && z0 < 1.2 && from.y > .2 && from.y < 2.) {
    const double dxArm = result.x - from.x, dyArm = result.y - from.y;
    const double dzArm = s * (p.z - result.z) - z0;
    // Raise the desired endpoint just enough for the entire
    // straight path to clear the boundary. Scale travel along that
    // direction if extrapolation would put the target too far forward.
    double slope = dzArm;
    auto check = [&](double t) {
      if (t <= 1e-8 || t >= 1) return;
      const double need = front(x0 + dxArm * t, from.y + dyArm * t);
      if (need > z0 + dzArm * t + 1e-9) slope = std::max(slope, (need - z0) / t);
    };
    for (double dir : {-1., 1.}) {
      if (dxArm != 0) check((dir * .19 - x0) / dxArm);
      if (dyArm != 0) check(((dir < 0 ? hem : 1.34) - from.y) / dyArm);
    }
    if (dyArm != 0 && sideApproach > 0) check((.76 - from.y) / dyArm);
    if (slope > dzArm + 1e-9 && project(from).reachable) {
      const double cap = std::max(.295, z0 + dzArm);
      const double amount = z0 + slope > cap ? (cap - z0) / slope : 1.;
      auto along = [&](double t) {
        return Vec3{from.x + t * dxArm, from.y + t * dyArm, from.z - s * t * slope};
      };
      double safe = amount;
      if (!project(along(safe)).reachable) {
        // Re-projecting the endpoint radially can turn the new line
        // back through the trunk. Shorten along the safe direction.
        safe = 0;
        double hi = amount;
        for (int i = 0; i < 18; ++i) {
          const double t = (safe + hi) * .5;
          if (project(along(t)).reachable) safe = t;
          else hi = t;
        }
      }
      output.closest = along(safe);
      output.bodyLimited = true;
      output.reachable = false;
    }
  }
  // Limit the initial wrist release for all recovery offsets.
  // Exact comparison with neutral causes a discontinuous jump
  // from a tiny grip adjustment. Start at the nearest legal blade
  // position in case the body has moved since the previous tick.
  if (!m.service && m.strokeTicks > returnRecovery - 15 && m.strokeTicks < returnRecovery) {
    const auto origin = project(from);
    const auto start = origin.closest;
    const double t = (returnRecovery - m.strokeTicks) / 15.;
    const double release = t * t * (3 - 2 * t);
    const double radius = std::max(.003, release * std::sqrt(square(start.x - p.x - s * .31) +
        square(start.y - 1.) + square(start.z - p.z + s * .35)));
    const auto goal = output.closest;
    const double dx = goal.x - start.x, dy = goal.y - start.y, dz = goal.z - start.z;
    const double distance = std::sqrt(square(dx) + square(dy) + square(dz));
    if (distance > radius + 1e-9) {
      auto along = [&](double f) {
        const Vec3 stop{start.x + f * dx, start.y + f * dy, start.z + f * dz};
        return origin.reachable ? stop : project(stop).closest;
      };
      auto inside = [&](Vec3 v) {
        if (origin.reachable) return project(v).reachable;
        return square(v.x - start.x) + square(v.y - start.y) + square(v.z - start.z)
            <= square(radius + 1e-10);
      };
      double hi = radius / distance;
      output.closest = along(hi);
      if (!inside(output.closest)) {
        // Body and table projection can push the wrist beyond
        // the release radius when a moving start was obstructed.
        double lo = 0.;
        output.closest = start;
        for (int i = 0; i < 16; ++i) {
          const double mid = (lo + hi) * .5;
          const Vec3 test = along(mid);
          if (inside(test)) {
            lo = mid;
            output.closest = test;
          } else hi = mid;
        }
      }
      output.reachable = false;
    }
  }
  return output;
}

ReachWindow forecast(Motion motion, PlayerState player, int side, Vec3 stance,
                     const Vec3* centres, int count) noexcept {
  ReachWindow result{};
  if (!centres || count <= 0 || !valid(motion)
      || !std::isfinite(stance.x) || !std::isfinite(stance.z)) return result;
  for (int i = 0; i < count; ++i) {
    if (i > 0) step(motion, player, side, track(motion, player, side, stance));
    if (reach(motion, player, side, centres[i]).reachable) {
      if (result.first < 0) result.first = i;
      result.last = i;
    } else if (result.first >= 0) {
      break;
    }
  }
  return result;
}
} // namespace tt::biomech
