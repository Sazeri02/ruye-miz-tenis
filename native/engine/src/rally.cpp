#include "engine/engine.hpp"
#ifdef TT_ENGINE_MATCH
#include "ball/ball.hpp"
#include <algorithm>
#include <cmath>
#include <iterator>

namespace tt::engine {
namespace {
using match::Action;
using match::Player;


constexpr auto view = match::View::FollowA;

void finish(Components& c, const match::Decision& result) {
    if (result.rallyEnded()) {
        c.toss.reset();
        for (auto& stroke : c.stroke) stroke = {};
        c.pauseTicks = result.gameWon ? Hz * 2 : Hz;
    }
}

bool dispatch(Components& c, Snapshot& s, Events& out, Action action,
              Player actor = Player::None) {
    auto result = c.rules.apply({s.tick, action, actor});
    if (!result.accepted() || !match::publish(c.rules, result, s, out)) return false;
    finish(c, result);
    return true;
}

void settle_grip(Snapshot& s, double blend) {
    for (int side = 0; side < 2; ++side) {
        auto& p = s.players[side];
        const double sign = side ? -1 : 1;
        const Vec3 goal{p.position.x + sign*.31, 1, p.position.z - sign*.35};
        const auto q = side ? Quat{} : Quat{0, 1, 0, 0};
        if (blend == 1) {
            p.paddle = goal;
            p.rotation = q;
        } else {
            p.paddle.x += (goal.x - p.paddle.x)*blend;
            p.paddle.y += (goal.y - p.paddle.y)*blend;
            p.paddle.z += (goal.z - p.paddle.z)*blend;
            p.rotation = blend_rotation(p.rotation, q, blend);
        }
    }
}

// Move relative to the athlete during the first 600 ms of the break.
// The ratio of remaining smoothstep distances makes this reproducible
// from any checkpoint, including one taken halfway through recovery.
void recovery(Snapshot& s, int pauseTicks) {
    constexpr int duration = Hz * 3 / 5;
    const int elapsed = (s.phase == Phase::game ? 2*Hz : Hz) - pauseTicks;
    if (elapsed < 0 || elapsed >= duration) return;
    auto remaining = [](int ticks) {
        const double t = static_cast<double>(ticks) / duration;
        return (1-t)*(1-t)*(1+2*t);
    };
    settle_grip(s, 1 - remaining(elapsed+1)/remaining(elapsed));
}

void stance(Snapshot& s) {
    settle_grip(s, 1);
    const auto root = s.players[s.server].position;
    const double sign = s.server ? -1 : 1;
    s.ball = {{root.x - sign*.16, 1.02, sign*std::max(1.54, sign*root.z - .38)}, {}, {}};
}

constexpr double tossSpeed = 2.2;
constexpr int strikeTick = 95;
constexpr double strikeHeight = 1.105;
constexpr double faceGap = .026; // ball radius plus a 6 mm half-blade

// A vertical toss has the same free-flight speed at the planned
// contact tick for every stationary release. Measure that once with
// the production drag model. Never feed this probe back to the ball.
const BallState& falling_toss() {
    static const BallState sample = [] {
        BallState toss{{0, 1.02, 1.54}, {0, tossSpeed, 0}, {}};
        for (int i = 0; i < 2*strikeTick; ++i)
            toss = ball::flight(toss, Dt*.5);
        return toss;
    }();
    return sample;
}

bool release(Components& c, Snapshot& s, Events& out) {
    c.releaseTick = s.tick;
    c.release = s.ball.position;
    c.ready = s.players[s.server];
    c.service = c.command[s.server];
    s.ball.velocity = {0, tossSpeed, 0};
    if (!dispatch(c, s, out, Action::TossBall, c.rules.score().server)) return false;
    // Scripted release assumes an open, visible palm and cleared free arm.
    // Rise, descent and court boundaries are measured by the rules tracker.
    c.toss.emplace(c.rules.score(), s.tick, match::courtBall(c.rules, s.ball, view), match::Release{true, true, true, true});
    out.items[out.count++] = {s.tick, Kind::serve, s.server, s.ball.position, tossSpeed};
    return true;
}

// Prescribed blade poses only. Ball and paddle solvers own all impulses.
void service_pose(const Components& c, Snapshot& s) {
    const auto age = s.tick - c.releaseTick;
    const double sign = s.server ? -1 : 1;
    const double depth = -sign * c.service.aimZ;
    // Brush underneath a falling toss on a cut serve. Open the blade
    // and trade forward drive for downward travel. The paddle solver
    // remains responsible for all spin and impulse transfer.
    const double cut = std::max(0., -c.service.spin);
    // A hard backspin drive carries further. Taper the top third of
    // the power range while keeping speed monotone for every spin.
    const double reserve = 1. - std::abs(c.service.spin);
    // Blend through a neutral pose between the two full trims.
    const double faceCut = cut + reserve*.78;
    const double trim = .47*faceCut*std::max(0., c.service.power - .67);
    // A gentle, short serve uses a slower forward stroke and a more
    // open face. The second bounce is entirely up to flight and friction.
    const double touch = std::clamp((-depth - .54)/.34, 0., 1.)
                       * std::clamp((.40 - c.service.power)/.23, 0., 1.);
    const double drive = 3.55 + .55*c.service.power + .38*depth - .4*faceCut - trim;
    const double top = std::max(0., c.service.spin);
    const double offset = c.release.x - std::clamp(c.release.x, -.16, .16);
    // Compensate for the longer path of a cross-court short cut.
    const double cross = std::max(0., -offset*c.service.aimX);
    const double soft = 2.2 + 1.2*faceCut*(1-faceCut) - .30*top + (.2*faceCut + .15*reserve)*cross;
    // The available sideline angle narrows from a wide stance.
    // Preserve the full cross-court turn when aiming inward.
    const double outward = std::max(0., offset*c.service.aimX);
    const double turn = .09*c.service.aimX - (.08 + .12*outward)*offset;
    const double speed = drive + touch*(soft - drive + soft*turn*turn*reserve);
    const double face = -.14 + .08*faceCut;
    const double pitch0 = face + touch*(.06 - .19*faceCut - .01*top - face);
    // The blade normal projected onto the vertical plane determines
    // the brush speed that removes topspin without cancelling sidespin.
    const auto& toss = falling_toss();
    const double tilt2 = pitch0*pitch0 + turn*turn;
    const double ny = 2*pitch0*std::sqrt(1-tilt2), nz = 1-2*tilt2;
    const double slope = speed*ny/nz;
    // A tilted face makes contact slightly before or after the
    // planned instant. Project the gap and relative closing speed
    // onto the normal to estimate the change in vertical velocity.
    const double gap = ny*(toss.position.y-strikeHeight) + faceGap*(nz-1);
    const double delay = gap/(speed*nz + slope*ny);
    static const double verticalAcceleration = ball::acceleration(toss.velocity, {}, {}).y;
    const double natural = toss.velocity.y + slope + verticalAcceleration*delay;
    const double brush = natural + cut*(-3-natural) + top*(1-natural);
    const double t = std::clamp((static_cast<double>(age) - strikeTick)*Dt, -.06, .032);
    const double u = std::min(1., age / 70.0);
    auto& player = s.players[s.server];
    const auto& a = c.ready.paddle;
    player.paddle = {a.x + (c.release.x - a.x)*u,
                     a.y + (strikeHeight - a.y + t*brush)*u,
                     a.z + (c.release.z + sign*(faceGap - t*speed) - a.z)*u};
#ifdef TT_ENGINE_MOVEMENT
    player.paddle = biomech::reach(c.motion[s.server], player, s.server, player.paddle).closest;
#endif
    const double pitch = pitch0*u;
    // From a wide stance turn slightly back toward the court. Do not
    // change central service or adjust the ball after it leaves the blade.
    const double yaw = turn*u;
    const double w = std::sqrt(1 - pitch*pitch - yaw*yaw);
    player.rotation = s.server ? Quat{-pitch, yaw, 0, w} : Quat{0, w, pitch, yaw};
}

constexpr int swingTicks = 33;

// Lateral component of the commanded blade quaternion. Aim and intercept
// both use world X. Keep the committed intercept even if the player moves
// or the ball changes course. Blend distances and gains are gameplay tuning.
double return_yaw(const Components::Stroke& stroke, double nearTable) {
    const double x = stroke.target.x, aim = stroke.command.aimX;
    constexpr double centre = .16; // metres, same central lane as service
    constexpr double wide = 2*ball::halfWidth/3;
    constexpr double turn = .11;
    if (std::abs(x) <= centre) return turn*aim;

    const auto ease = [](double u) { return u*u*(3 - 2*u); };
    const double weight = ease(std::min(1., (std::abs(x) - centre)/(wide - centre)));
    // Less room to turn outward, more to play across the table. Soften
    // the transition at neutral. The slope stays at least .2 even at
    // full deflection. Shorten the cross-court turn on an extended reach.
    const double crossGain = .50 - .08*nearTable;
    const double bias = .16 + crossGain*std::sqrt(aim*aim + .20*.20);
    const double wideAim = (.20 + crossGain)*aim - std::copysign(bias, x);
    const double yaw = turn*(aim + weight*(wideAim - aim));

    // Ease the wider wrist movement over six ticks in and ten out.
    // Hold through tick 18. The normal pose filter still acts every tick.
    const double phase = std::min({1., stroke.age/6., (swingTicks + 1 - stroke.age)/10.});
    return yaw*(1 - weight*(1 - ease(phase)));
}

// A swing chooses a reachable target once. There is no homing after
// commitment. The solver can miss a late, early or out-of-reach attempt.
void returns(Components& c, Snapshot& s) {
    constexpr int impact = 18;
    for (int side = 0; side < 2; ++side) {
        auto& stroke = c.stroke[side];
        auto& player = s.players[side];
        const double sign = side ? -1 : 1;
        if (!stroke.age && c.command[side].swing && !c.toss) {
            stroke.age = 1;
            stroke.command = c.command[side];
            // A late or speculative swing is still visible, but never
            // remap a departing ball onto the striker's own half. This
            // previously carried remote floor height into the wrist IK.
            const auto root = player.position;
            stroke.target = {root.x + sign*.26, 1, root.z - sign*.35};
            if (sign * s.ball.velocity.z > 0) {
                auto prediction = s.ball;
                bool complete = true;
                for (int i = 0; i < impact; ++i) {
                    if (ball::advance(prediction).exhausted) {
                        complete = false;
                        break;
                    }
                }
                if (complete && sign * prediction.position.z > 0 &&
                    sign * prediction.velocity.z > 0) {
                    stroke.rise = prediction.velocity.y;
                    stroke.target = prediction.position;
                    // A short ball can be taken over the playing surface.
                    // Anatomical limits are applied by the reach solver.
                    stroke.target.z = sign*std::clamp(sign*stroke.target.z, .79, 2.15);
                }
            }
        }
        const auto root = player.position;
        Vec3 target{root.x + sign*.31, 1, root.z - sign*.35};
        double pitch = 0, yaw = 0;
        if (stroke.age) {
            const auto& shot = stroke.command;
            const double dt = std::clamp((stroke.age - impact)*Dt, -.030, .044);
            const double depth = -sign * shot.aimZ;
            // At low contact trade some forward drive for an upward
            // brush. Keep the deliberate chop and high strokes intact.
            const double low = std::clamp((1.015 - stroke.target.y)/.095, 0., 1.)
                             * std::clamp((shot.spin + .72)/.52, 0., 1.);
            // A low, soft underspin touch still needs forward travel
            // and an open face. Blend continuously into the normal drive.
            const double push = low * std::clamp((.45 - shot.power)/.18, 0., 1.)
                                    * std::clamp((.10 - shot.spin)/.28, 0., 1.);
            // A steep drop inside the end line gives a hard underspin
            // stroke less room to drive. Shorten the stroke and open
            // the face without altering the requested brush direction.
            const double slice = std::clamp((-shot.spin - .55)/.35, 0., 1.)
                               * std::clamp((1.46 - sign*stroke.target.z)/.23, 0., 1.)
                               * std::clamp((shot.power - .55)/.32, 0., 1.)
                               * std::clamp((-stroke.rise - .35)/.5, 0., 1.);
            const double forward = 1.60 - 1.25*slice + 2.4*shot.power + .15*depth - 1.20*low + .45*push;
            target = stroke.target;
            // Just above the playing surface take a falling ball earlier on the blade.
            // The contact window still depends on player timing.
            const double pickup = slice*std::clamp((.842 - stroke.target.y)/.045, 0., 1.);
            target.z += sign*(.026 - dt*forward - .013*pickup);
            // A ball still rising off the table needs less help than
            // one dropping below the tape. Use the prediction at commit,
            // never a correction based on the ball after the swing starts.
            const double lift = std::clamp(2.25 - 2*stroke.rise, .15, 2.9);
            // Aim a little below the middle of the blade at low contact
            // over the table. Leave room for a brush before impact.
            const double nearTable = std::clamp((1.57-sign*stroke.target.z)/.18,0.,1.);
            target.y += nearTable*std::max(0., .876-target.y) + dt*(.65 + shot.spin*1.8 + lift*low);
            // Close the face a little on strong, close-to-table drives.
            // Deeper contact positions need a more open face for clearance.
            const double reach = std::clamp((sign*stroke.target.z - 1.50)*.085
                                            - .020*(shot.power - .4), -.025, .033);
            pitch = .08*push - .027 + .002*depth - .050*shot.spin + reach
                    + std::clamp((1.03 - target.y)*.19, -.04, .04);
            // Open the face for a steeply descending approach. On a
            // push the existing open-face preparation supplies part
            // of this correction. A rising ball needs no extra lift.
            const double drive = std::clamp((shot.spin + .10)/.50, 0., 1.);
            const double fall = std::max(0., -stroke.rise);
            const double closing = std::clamp(stroke.rise*.022, 0., .035);
            pitch += drive*(std::min(.075, .053*fall) - closing)
                   + push*std::clamp(.048*(fall - 1.26), 0., .055);
            pitch += slice*std::clamp(.015 + .083*fall - .024*pickup, 0., .215);
            yaw = return_yaw(stroke, nearTable);
            if (++stroke.age > swingTicks) stroke = {};
        }
#ifdef TT_ENGINE_MOVEMENT
        target = biomech::reach(c.motion[side], player, side, target).closest;
#endif
        const double room = std::clamp((1.64-sign*target.z)/.18, 0.,1.);
        target.y = std::max(target.y, .76 + .087*room);
        auto& p = player.paddle;
        const double x = target.x - p.x, y = target.y - p.y, z = target.z - p.z;
        const double length = std::sqrt(x*x + y*y + z*z);
        const double limit = (stroke.age ? 8.5 : 3.0)*Dt;
        const double k = length > limit ? limit/length : 1;
        p = {p.x + x*k, p.y + y*k, p.z + z*k};
        const double w = std::sqrt(1 - pitch*pitch - yaw*yaw);
        Quat rotation = side ? Quat{-pitch, yaw, 0, w} : Quat{0, w, pitch, yaw};
        // Turn the wrist to keep the grip above a low over-table ball.
        // Rotate about the blade normal, preserving the chosen face.
        const double inside = std::min(sign*p.z, sign*target.z);
        const double height = std::min(p.y, target.y);
        const double extension = std::clamp((1.70-inside)/.30, 0., 1.);
        const double lowGrip = std::clamp((1.03-height)/.10, 0., 1.);
        // About 94 degrees at full extension. Use the same normalized
        // blend as replay, avoiding platform-dependent sin/cos rounding.
        constexpr Quat across{0, 0, .7311458297268958, .6822212072876136};
        const auto roll = blend_rotation({}, across, extension*lowGrip);
        const double u = roll.z, v = roll.w;
        const auto q = rotation;
        rotation = {q.x*v + q.y*u, q.y*v - q.x*u, q.z*v + q.w*u, q.w*v - q.z*u};
        player.rotation = blend_rotation(player.rotation, rotation, .25);
    }
}

constexpr double endClearance = ball::halfLength + ball::radius;

// ITTF 2.5.8. A rising ball above the court can still be obstructed.
// Outside the footprint, project the incoming velocity onto the
// direction to the nearest point on the playing surface.
match::Flight approach(Vec3 p, Vec3 v) {
    if (p.y > ball::tableY && std::abs(p.x) <= ball::halfWidth && std::abs(p.z) <= ball::halfLength)
        return match::Flight::AboveSurface;
    const double closing = (std::clamp(p.x, -ball::halfWidth, ball::halfWidth)-p.x)*v.x
        + (ball::tableY-p.y)*v.y
        + (std::clamp(p.z, -ball::halfLength, ball::halfLength)-p.z)*v.z;
    return closing > 0 ? match::Flight::TowardsSurface : match::Flight::AwayFromSurface;
}

bool judge(const Snapshot& start, Components& c, Snapshot& s, Events& out,
           const PaddleApproach& incoming) {
    // The flight adapter ends at the tick boundary. Publish the terminal
    // sample at the floor crossing, without inventing a rebound.
    if (s.ball.position.y < ball::radius && start.ball.position.y > ball::radius) {
        const double fraction = (start.ball.position.y - ball::radius) /
                                (start.ball.position.y - s.ball.position.y);
        s.ball = interpolate(start, s, fraction).ball;
        s.ball.position.y = ball::radius;
    }
    const int physicalCount = out.count;
    for (int i = 0; i < physicalCount && c.rules.live(); ++i) {
        const auto& event = out.items[i];
        match::Toss facts{};
        auto flight = match::Flight::Unknown;
        if (event.kind == Kind::paddle) {
            // A raw second blade contact is not evidence of deliberate
            // double striking. Keep the physics event for presentation.
            if (static_cast<Player>(event.side) != c.rules.nextHitter()) continue;
            if (c.toss) {
                // ITTF 2.6.2–4. The outgoing brush can reverse the vertical
                // velocity or carry the ball across the end plane.
                const BallState atStrike{incoming.centre[i], incoming.velocity[i], {}};
                if (!c.toss->sample(s.tick, match::courtBall(c.rules, atStrike, view),
                                    true, true, incoming.seconds[i]) || !c.toss->read(facts))
                    return false;
            } else if (c.rules.phase() != match::Phase::Playable)
                flight = approach(incoming.centre[i], incoming.velocity[i]);
        }
        Events call{};
        call.items[call.count++] = event;
        // Judge the end plane with the same centre used for approach.
        // Leave the actual blade contact intact in the public event.
        if (flight != match::Flight::Unknown) call.items[0].position = incoming.centre[i];
        const auto result = match::consumeContacts(c.rules, s, call, c.toss ? &facts : nullptr,
                                                   flight, view);
        if (!result.ok()) return false;
        if (event.kind == Kind::paddle) c.toss.reset();
        for (int j = 1; j < call.count; ++j) {
            if (out.count >= static_cast<int>(std::size(out.items))) return false;
            out.items[out.count++] = call.items[j];
        }
        finish(c, result.last);
    }
    if (!c.rules.live()) return true;
    if (c.toss && !c.toss->sample(s.tick, match::courtBall(c.rules, s.ball, view), true, true)) return false;
    // ITTF 2.5.14, 2.10.1.4. Wait for the entire sphere to clear the
    // receiving end, including its extension beyond the sidelines. Process
    // the swept contacts first so a rim hit in this tick stays playable.
    const auto phase = c.rules.phase();
    const bool awaitingBounce = phase == match::Phase::ServerBounce ||
        phase == match::Phase::ReceiverBounce || phase == match::Phase::ReturnFlight;
    const double direction = c.rules.nextHitter() == Player::A ? 1 : -1; // FollowA
    const bool longBall = awaitingBounce && direction * start.ball.position.z <= endClearance &&
                          direction * s.ball.position.z > endClearance;
    if (longBall || s.ball.position.y <= ball::radius || std::abs(s.ball.position.z) > 6 ||
        std::abs(s.ball.position.x) > 4) {
        if (out.count >= static_cast<int>(std::size(out.items))) return false;
        if (s.ball.position.y <= ball::radius)
            out.items[out.count++] = {s.tick, Kind::floor, s.ball.position.z < 0 ? 1 : 0,
                                      s.ball.position, ball::norm(s.ball.velocity)};
        return dispatch(c, s, out, Action::Out);
    }
    return true;
}
} // namespace

bool rally(const Snapshot& start, Snapshot& s, Components& c, Events& out) noexcept {
    if (s.phase == Phase::match) return true;
    if (c.pauseTicks > 0) {
        recovery(s, c.pauseTicks);
        if (--c.pauseTicks == 0) {
            if (s.phase == Phase::game && !dispatch(c, s, out, Action::NextGame)) return false;
            s.phase = Phase::ready;
            stance(s);
        }
        return true;
    }
    if (s.phase == Phase::ready) {
        stance(s);
        return !c.command[s.server].serve || release(c, s, out);
    }
    if (s.phase != Phase::rally) return true;
    // A detached rally snapshot is also a supported solver fixture.
    if (!c.rules.live()) return contacts(start, s, out);
    if (s.tick - c.releaseTick <= 103) service_pose(c, s);
    else returns(c, s);
    PaddleApproach incoming;
    if (!contacts(start, s, out, &incoming)) return false;
    return judge(start, c, s, out, incoming);
}

} // namespace tt::engine
#endif
