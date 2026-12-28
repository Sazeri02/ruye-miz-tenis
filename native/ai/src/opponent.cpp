#include "ai/opponent.hpp"

namespace tt::ai {
namespace {
constexpr int contactTicks = 18; // 75 ms at the shared 240 Hz
constexpr int recoveryTicks = 31;

float axis(float x) { return std::clamp(x, -1.f, 1.f); }
float approach(float delta, float speed) {
    // Reserve braking distance for a diagonal stop and leave room for
    // delayed input slew. Linear approach near zero prevents foot chatter.
    float distance = std::max(0.f, std::abs(delta) - .012f);
    float velocity = std::min(13.f * distance, std::sqrt(15.f * distance));
    return std::copysign(velocity / speed, delta);
}

// Estimate how far the outside leg will carry the root before contact
// even if it starts braking now. Use less than the full 14 m/s² brake
// to reserve some support for the simultaneous change in depth.
float plantX(float target, float ballX, float x, float vx) {
    const float outward = std::copysign(1.f, ballX);
    const float speed = outward * vx;
    if (speed <= 0 || outward * (target - x) <= 0) return target;
    constexpr float deceleration = 12.f;
    const float brake = std::min(float(contactTicks * Dt), speed / deceleration);
    const float carry = (speed - .5f * deceleration * brake) * brake;
    const float reach = outward * (ballX - x) - carry;
    const float wide = std::clamp((std::abs(ballX) - .72f) * 5.f, 0.f, 1.f);
    const float reserve = std::clamp((.65f - reach) * 6.f, 0.f, 1.f);
    // Let the ordinary approach finish small shuffles. Blend in the
    // extra braking over 4–10 cm of predicted travel before contact.
    const float carryWeight = std::clamp((carry - .04f) / .06f, 0.f, 1.f);
    return target + (x - target) * wide * reserve * carryWeight;
}
}

void Opponent::reset(std::uint32_t seed, Skill skill, int player) {
    ability = profile(skill);
    side = player == 0 ? 0 : 1;
    // Adjacent tournament seeds otherwise start xorshift with almost
    // identical high bits, synchronising the first service across matches.
    rng = seed + 0x9e3779b9u;
    rng = (rng ^ (rng >> 16)) * 0x7feb352du;
    rng = (rng ^ (rng >> 15)) * 0x846ca68bu;
    rng ^= rng >> 16;
    if (!rng) rng = 0x91e10da5u;
    // Use the mixed match seed without consuming a service or motor draw.
    gameStyle = static_cast<Style>(rng % 3u);
    active = false;
    learnedX = lastSide = repetition = spread = 0;
    lastZone = 0;
    phase = Phase::match;
    clearPoint();
}

void Opponent::changeEnds() {
    side = 1 - side;
    learnedX = -learnedX;
    lastSide = -lastSide;
    if (lastZone) lastZone = lastZone % 2 ? lastZone + 1 : lastZone - 1;
    active = false;
    clearPoint();
}

void Opponent::observePlacement(float x) {
    const float rate = ability.learning;
    const float lane = std::abs(x) < .18f ? 0.f : std::copysign(1.f, x);
    learnedX += rate * (x - learnedX);
    spread += rate * (std::abs(x) - spread);
    // A repeated lane contributes +1, a switch -1, and a body ball
    // weakens the sequence. Retain only the exponentially weighted tendency.
    repetition += rate * (lastSide * lane - repetition);
    lastSide = lane;
}

float Opponent::placementBias() const {
    // Prefer the overall centroid until a repeat or switch pattern persists.
    const float evidence = std::clamp((std::abs(repetition) - .38f)*2.f, 0.f, 1.f);
    const float prediction = std::copysign(spread, repetition * lastSide);
    return learnedX + (prediction - learnedX) * evidence * std::abs(lastSide);
}

void Opponent::clearPoint() {
    samples = readyTicks = recovery = 0;
    coastTicks = 0;
    previousX = 0;
    flight = {};
    output = {};
    servicePlan = {};
    load = 0;
    shot = Stroke::none;
    sampled = committed = served = false;
    plannedDepth = laneX = targetX = targetZ = error = jitter = targetError = choice = 0;
}

float Opponent::noise() {
    rng ^= rng << 13;
    rng ^= rng >> 17;
    rng ^= rng << 5;
    return static_cast<float>(rng >> 8) * (1.f / 8388608.f) - 1.f;
}

void Opponent::move(float dx, float dz) {
    // Approach the stance with a dead zone, bounded diagonal speed and input slew.
    dx = approach(dx, 4.2f);
    dz = approach(dz, (side ? -dz : dz) > 0 ? 2.65f : 3.15f);
    const float scale = ability.agility / std::max(ability.agility, std::sqrt(dx*dx + dz*dz));
    const double limit = .045 * ability.agility;
    output.moveX += std::clamp(dx * scale - output.moveX, -limit, limit);
    output.moveZ += std::clamp(dz * scale - output.moveZ, -limit, limit);
    auto length = std::sqrt(output.moveX*output.moveX + output.moveZ*output.moveZ);
    if (length > 1) {
        output.moveX /= length;
        output.moveZ /= length;
    }
}

void Opponent::prepareServe(float rivalX, bool pressure) {
    // Mix placement into space with occasional balls towards the body.
    // The service clock and target depend on the seed, never wall time.
    // Draw errors in the player's frame so rotating the court mirrors
    // the whole command stream, including random target offsets.
    const float direction = side ? 1.f : -1.f;
    float draw = noise();
    bool open = std::abs(rivalX) > .14f && draw < ability.attack * .82f;
    // A centred receiver leaves two lanes. Use the magnitude of the
    // same symmetric draw for a continuum from elbow to wide placement.
    const float width = 0.55f + 0.24f * (2.f * std::abs(draw) - 1.f);
    float lane = open ? -std::copysign(.72f, rivalX) :
                 std::abs(rivalX) > .14f ? rivalX : direction * std::copysign(width, draw);
    bool shortServe = noise() < (pressure ? .51f : .23f);
    int zone = (lane > 0 ? 1 : 2) + (shortServe ? 2 : 0);
    if (zone == lastZone && noise() < .33f) shortServe = !shortServe;
    lastZone = (lane > 0 ? 1 : 2) + (shortServe ? 2 : 0);
    servicePlan.aimX = axis(lane + direction * noise() * ability.aimError);
    servicePlan.aimZ = direction * ((shortServe ? .20f : .68f) + noise() * .06f);
    servicePlan.power = (shortServe ? 0.32f : 0.8f) + noise() * .06f;
    servicePlan.spin = (noise() < (shortServe ? .46f : -.13f) ? -.71f : .52f) + noise() * .24f;
    // The shared service pose now contributes 0.38 m/s per unit of
    // depth and 0.55 m/s per unit of power. Budget the two together
    // before correcting for the effect of brushing the ball.
    servicePlan.power += .14 * servicePlan.spin - (.38 / .55) * std::abs(servicePlan.aimZ);
    const double depthPace = .38 * std::abs(servicePlan.aimZ);
    servicePlan.power = std::clamp(servicePlan.power, std::max(0., (.085 - depthPace)/.55),
                                   (.525 - depthPace)/.55);
    servicePlan.serve = true;
}

void Opponent::planCounter(const detail::Intercept& hit, float gap, float rivalX, bool pressure) {
    // Style changes the appetite for risk, never the movement or error limits.
    const float initiative = gameStyle == Style::attacker ? 1.f :
                             gameStyle == Style::blocker ? -1.f : 0.f;
    const float caution = std::clamp(1.5f * gap + .12f * std::max(0.f, load - .65f) +
                                     (pressure ? .28f : 0.f), 0.f, 1.f);
    const float draw = .5f + .5f * choice;
    const float attack = .53f + .18f * initiative - .55f * caution;
    const bool shortBall = hit.ball.z < 1.28f || hit.ball.y < .13f;
    // Draw pace and placement separately at commitment. A choice to loop
    // should not imply either an elbow target or a particular blade speed.
    const float touch = noise();
    // A soft ball earns a push until it sits up. Spread the transition
    // over a band of heights instead of attacking every apex above a cutoff.
    const float opening = std::clamp((hit.ball.y - .23f) * 40.f + .35f * (attack - .5f), 0.f, 1.f);
    const float room = std::clamp((hit.ball.y - .13f) * 14.f, 0.f, 1.f);
    const float drive = std::clamp(attack + .40f * (room - .55f), .05f, .90f);
    // Reserve height on the descent for a late contact. A high ball
    // can still be put away after the apex if the feet are set.
    const float clearance = hit.ball.y + std::min(0.f, hit.rise) * (.03f + ability.timingError);
    const bool finish = gap < .22f && clearance > .30f && hit.speed < 5.f;
    const bool stretched = gap > .15f && (side ? hit.ball.x : -hit.ball.x) > .60f &&
                           hit.speed >= 3.6f && hit.speed < 5.f && hit.ball.y >= .13f && hit.ball.y < .24f;
    if (hit.speed < 3.6f && (shortBall || draw >= opening)) {
        shot = Stroke::push;
        // Narrow the touch variation as a slow ball drops towards the table.
        const float pickup = std::clamp((2.7f - hit.speed) * 3.f, 0.f, 1.f) *
                             std::clamp(-1.5f * hit.rise, 0.f, 1.f);
        output.power = .26f + .004f * pickup + (.03f - .025f * pickup) * touch;
        output.spin = -.18f - .005f * pickup + (.02f - .016f * pickup) * touch;
    } else if (stretched) {
        // At full backhand extension the flat block tends to carry long.
        // Brush the ball back towards the middle to recover.
        shot = Stroke::loop;
        output.power = .55f + .04f * touch;
        output.spin = .75f + .08f * touch;
    } else if (hit.speed >= 5.f && hit.ball.y < .24f) {
        // Absorb an incoming drive with a nearly neutral blade.
        shot = Stroke::block;
        output.power = .14f + .05f * touch;
        output.spin = .035f * touch;
    } else if (hit.ball.y < .24f) {
        // A ball barely clearing the tape offers less room for a forward swing.
        if (draw > drive || gap > .35f) {
            shot = Stroke::block;
            output.power = .25f - .08f * room + .025f * touch;
            output.spin = .015f;
        } else {
            shot = Stroke::loop;
            output.power = .52f + .14f * room + .04f * touch;
            output.spin = .16f + .11f * room + .02f * touch;
        }
    } else if (shortBall || gap > .35f || hit.speed > 6.f || (draw > attack && hit.speed > 5.f)) {
        shot = Stroke::block;
        output.power = .42f + .05f * touch;
        output.spin = .25f;
    } else if (finish && draw < ability.attack + .15f * initiative - .50f * caution) {
        shot = Stroke::smash;
        output.power = .85f + .06f * touch - .06f * caution;
        output.spin = .26f;
    } else {
        shot = Stroke::loop;
        output.power = .68f + .06f * initiative + .065f * touch - .10f * caution;
        output.spin = .36f + .08f * touch;
    }
    const float depth = .79f + .035f * initiative - .10f * caution + .09f * touch + .06f * hit.spinCue;
    output.aimZ = (side ? 1.f : -1.f) * (shortBall ? .32f : depth);
    const float width = .49f + .05f * initiative - .12f * caution + .045f * touch;
    const float bodyChance = .22f - .10f * initiative + .15f * caution;
    placeCounter(hit, rivalX, width, bodyChance, stretched);
}

void Opponent::placeCounter(const detail::Intercept& hit, float rivalX, float width, float bodyChance,
                            bool stretched) {
    const float direction = side ? 1.f : -1.f;
    const float placement = noise();
    // Approximate the passive lateral carry and extra travel at full yaw
    // from observed counter landings in the engine.
    const float travel = shot == Stroke::block ? .70f : .60f;
    const float carry = shot == Stroke::block ? .15f : shot == Stroke::push ? .13f : .09f;
    const float neutral = 1.05f * hit.ball.x + carry * hit.drift;
    // Lead the elbow a little during recovery, with room for a change of
    // direction before the ball arrives. A runner can leave space behind.
    const float shift = std::clamp(.15f * flight.rivalSpeed(), -.20f, .20f);
    const float receiver = rivalX + shift;
    const float elbow = receiver + direction * .08f;
    float target = elbow;
    if (stretched) target = 0.f;
    else if (std::abs(placement) > bodyChance) {
        // Prefer space against a displaced receiver. From the middle, mix
        // both wings. From an angle, sometimes play behind the receiver.
        float open = direction * placement;
        if (std::abs(receiver) > .12f) open = -receiver;
        else if (std::abs(shift) > .10f) open = -shift;
        else if (std::abs(neutral) > .08f)
            open = std::abs(placement) > .80f ? neutral : -neutral;
        target = std::copysign(width, open);
        // Play down the line if the diagonal cannot clear centre by 12 cm.
        if (std::copysign(1.f, target) * neutral + travel < .12f)
            target = std::copysign(width, neutral);
        // When the receiver has recovered, occasionally break a repeated
        // corner pattern. Use the elbow if the other wing is out of reach.
        if (std::abs(target - laneX) < .15f && std::abs(receiver) < .25f &&
            std::abs(placement) > .55f) {
            if (std::abs(-target - neutral) < travel) target = -target;
            else if (std::abs(elbow - neutral) < travel) target = elbow;
        }
    }
    const float reachable = std::clamp(target, neutral - travel, neutral + travel);
    laneX = std::clamp(reachable, -.60f, .60f);
    const float yaw = axis((laneX - neutral) / travel);
    output.aimX = axis(yaw + targetError);
}

void Opponent::plan(const detail::Intercept& hit, float gap, float rivalX, bool pressure) {
    if (flight.countering()) {
        planCounter(hit, gap, rivalX, pressure);
        return;
    }
    // Routine exchanges have the same risk budget at every level.
    // Stronger players convert attackable high balls more often without
    // forcing low loops into the net through excess aggression.
    const float attack = .61f - (pressure ? .13f : 0.f);
    const float finish = ability.attack - (pressure ? .13f : 0.f);
    const float draw = .5f + .5f * choice;
    bool shortBall = hit.ball.z < 1.28f || hit.ball.y < .13f;
    if (flight.receiving() && hit.ball.z > 1.625f) {
        // A deep contact does not imply a fast serve. Carry the
        // ball on a compact loop when it arrives gently and take
        // pace off the blade as more speed comes from the bounce.
        const float pace = std::clamp((hit.speed - 3.f) * 2.5f, 0.f, 1.f);
        const float space = std::clamp((hit.ball.z - 1.625f) * 7.f, 0.f, 1.f);
        // A stretched stance or a defensive choice favours a block,
        // even on an attackable delivery. Close the transition smoothly.
        const float caution = std::clamp((choice + 1.f) * .5f - finish, 0.f, 1.f);
        const float absorb = std::clamp(space * (pace + caution + gap), 0.f, 1.f);
        shot = absorb < .45f ? Stroke::loop : Stroke::block;
        output.power = .77f + absorb * (-.55f + .09f * choice);
        output.spin = .69f + .06f * choice + absorb * (-.17f + .06f * choice);
    } else if (flight.receiving() && hit.ball.z < 1.25f && hit.rise < -1.8f) {
        // The early pickup still meets a steeply falling serve.
        // Use a compact open-face touch here. A full cutting swing
        // on this drop kills the rebound on the other side.
        shot = Stroke::push;
        output.power = .27;
        output.spin = -.18;
    } else if (flight.receiving() && hit.ball.z < 1.51f && hit.rise < .35f) {
        // Open the face to lift a falling serve. The shared action
        // couples blade pitch and brush direction through spin.
        shot = Stroke::push;
        const float low = std::clamp((1.33f - hit.ball.z) * 10.f, 0.f, 1.f);
        // A push near the apex travels further than a pickup. Ease
        // off the forward drive as the observed height rises.
        const float high = std::clamp((hit.ball.y - .17f) * 14.f, 0.f, 1.f);
        // Horizontal depth alone cannot identify a low pickup. If
        // the ball is still high over the table it needs no extra pace.
        output.power = .90f + .10f * low * (1.f - high) - .075f * high;
        output.spin = axis(-.24f + 1.6f * hit.rise - .55f * low);
    } else if (hit.speed >= 5.7f && hit.ball.y < .20f) {
        // Borrow pace from the drive. For a low, fast ball take speed
        // off the blade and brush more, with less room below the ball.
        const float room = std::clamp((hit.ball.y - .10f) * 16.f, 0.f, 1.f);
        shot = Stroke::block;
        output.power = .08f + .08f * room;
        output.spin = .25f - .10f * room;
    } else if (hit.speed < 4.7f && shortBall) {
        shot = Stroke::push;
        output.power = .27;
        output.spin = -.18;
    } else if (shortBall || gap > .45f || hit.speed > 6.f || (draw > attack && hit.speed > 5.f)) {
        shot = Stroke::block;
        output.power = .42;
        output.spin = .25;
    } else if (hit.ball.y > .33f && draw < finish) {
        shot = Stroke::smash;
        output.power = .90;
        output.spin = .26;
    } else {
        shot = Stroke::loop;
        output.power = .73 + .08f * attack;
        output.spin = .73f - .06 * attack + .06f * choice;
    }
    // Vary a wide angle into open space with a jam at the playing elbow.
    const float direction = side ? 1.f : -1.f;
    const float line = std::abs(rivalX) > .12f ? -rivalX :
                       std::abs(hit.ball.x) > .001f ? -hit.ball.x : direction;
    const float wide = std::copysign(.57f + .26f * attack, line);
    // The yaw available from wide contact rarely takes the ball past
    // centre. Against a centred receiver attack down the line instead.
    const bool stretched = flight.receiving() && std::abs(hit.ball.x) > .45f &&
                           std::abs(rivalX) < .22f;
    const float attackLane = stretched ? std::copysign(.62f, hit.ball.x) : wide;
    const float lane = choice < -.57f ? rivalX / .76f + direction * .1f : attackLane;
    laneX = .76f * axis(lane);
    // The blade turns about the contact point. From observed return
    // landings, a unit of yaw control gives about .64 m of lateral
    // travel. A diagonal return must also cancel the contact offset.
    const float yaw = axis((laneX - 1.05f * hit.ball.x) / .64f);
    output.aimX = axis(yaw + targetError);
    // A down-the-line attack has less table to work with. Trade some
    // drive for brush according to the commanded blade angle.
    if (flight.receiving() && (shot == Stroke::loop || shot == Stroke::smash)) {
        const float straight = std::clamp((.85f - std::abs(float(output.aimX))) * 2.f, 0.f, 1.f);
        output.power -= .12 * straight;
        output.spin += .16 * straight;
    }
    // Give a braking bounce more depth margin and keep short-ball touches short.
    const float depth = shortBall ? .32f : .80f + .09f * choice + .06f * hit.spinCue;
    output.aimZ = direction * depth;
}

InputCommand Opponent::step(const Snapshot& state) {
    if (active && state.tick == lastTick) return output;
    // Keep short delivery gaps on the original observation clock.
    // Longer discontinuities require fresh samples before rally decisions.
    const auto elapsed = active && phase == state.phase ? state.tick - lastTick : 1u;
    const bool lostTrack = elapsed > 4u && phase != Phase::ready;
    if (!active || state.phase != phase || lostTrack) clearPoint();
    active = true;
    lastTick = state.tick;
    phase = state.phase;
    output.serve = output.swing = false;
    if (phase != Phase::ready && phase != Phase::rally) return output;

    const auto& root = state.players[side].position;
    float sign = side ? -1.f : 1.f;
    const float x = static_cast<float>(root.x), z = static_cast<float>(root.z);
    const float vx = samples && std::isfinite(previousX)
        ? std::clamp((x - previousX) * Hz / elapsed, -4.2f, 4.2f) : 0.f;
    previousX = x;
    if (!std::isfinite(x) || !std::isfinite(z)) {
        coastTicks = 0;
        output = {};
        return output;
    }
    float rivalX = float(state.players[1-side].position.x);
    if (!std::isfinite(rivalX)) rivalX = 0.f;
    float desiredX = .42f * placementBias();
    float desiredZ = sign * 1.96f;
    const bool pressure = std::max(state.score[0], state.score[1]) >= 9 &&
                          std::abs(state.score[0] - state.score[1]) <= 2;
    if (phase == Phase::ready) {
        // Centre the offset service grip before choosing a lane. Only
        // ordinary footwork can move the ball before release.
        if (state.server == side) desiredX = sign * .16f;
        if (state.server == side && !served) {
            if (!readyTicks) serveAt = 188 + int(24 * noise()) + (pressure ? 12 : 0);
            const int size = ability.latencyTicks + 1;
            const int slot = readyTicks % size;
            delay[slot].rivalX = rivalX;
            ++readyTicks;
            if (readyTicks == 64)
                prepareServe(delay[(slot + 1) % size].rivalX, pressure);
            if (readyTicks >= serveAt) {
                servicePlan.moveX = output.moveX;
                servicePlan.moveZ = output.moveZ;
                output = servicePlan;
                shot = Stroke::serve;
                served = true;
            }
        }
        if (state.server == side) desiredX += .34f * float(servicePlan.aimX);
        move(desiredX - x, desiredZ - z);
        return output;
    }

    // Local motor demand decays between efforts. It broadens the existing
    // motor-error distribution without forcing a miss or changing physics.
    const float drive = float(output.moveX*output.moveX + output.moveZ*output.moveZ);
    load = std::clamp(load + (.72f * drive - .11f) / Hz, 0.f, 3.f);
    const auto& ball = state.ball.position;
    const int size = ability.latencyTicks + 1;
    const int slot = int(state.tick % unsigned(size));
    delay[slot] = {state.tick * Dt,
        {float(ball.x), float(ball.y - .76), float(ball.z * sign)},
        rivalX};
    samples = std::min(size, samples + (lostTrack ? 1 : int(elapsed)));
    if (samples >= size) {
        const auto& seen = delay[(slot + 1) % size];
        // Apply visibility checks only when the sample reaches the head
        // of the delayed stream. An occlusion cannot reveal live ball state.
        const auto& p = seen.ball;
        const double expected = (state.tick - unsigned(ability.latencyTicks)) * Dt;
        const bool visible = seen.seconds == expected && std::isfinite(p.x) &&
                             std::isfinite(p.y) && std::isfinite(p.z);
        if (plannedDepth > 0.f) {
            // Project the midpoint between the two end-line corners out
            // to our usual strike depth. Approximate the far contact by
            // the delayed rival position at the same depth. A consistent
            // repeat or switch pattern can override this neutral cover.
            constexpr float projection = (1.56f - 1.37f) / (1.56f + 1.37f);
            const float centre = seen.seconds == expected
                ? -projection * std::clamp(seen.rivalX, -1.25f, 1.25f) : 0.f;
            const float trust = std::min(1.f, .2f + 1.6f * std::abs(repetition));
            desiredX = centre + (desiredX - centre) * trust;
        }
        const int reversal = visible ? flight.observe(seen) : 0;
        if (reversal) {
            sampled = committed = false;
            if (reversal > 0) {
                // Error stays correlated throughout this stroke.
                const float strain = std::max(0.f, load - .65f);
                error = -sign * noise() * ability.readError * (1.f + .30f * strain);
                jitter = noise() * ability.timingError * (1.f + .53f * strain);
                choice = noise();
                targetError = -sign * noise() * ability.aimError * (1.f + .35f * strain);
            }
        }
        // Once moving in the exchange, take the counter near the table.
        const float stepIn = load > .1f ? .06f * ability.attack : 0.f;
        float prepareX = 0;
        auto hit = visible && !committed && !recovery
            ? flight.predict(state.tick * Dt, 1.56f - stepIn,
                             flight.countering() ? &prepareX : nullptr) : detail::Intercept{};
        // Start a short lateral weight shift on a marginal wide ball.
        // Wait for a clear flight before planting, learning or swinging.
        if (prepareX != 0) {
            const float lane = prepareX + error - desiredX;
            desiredX += std::copysign(std::clamp(std::abs(lane) - .55f, 0.f, .18f), lane);
        }
        // A short service may already be falling steeply by the usual
        // contact depth. Advance the target towards the estimated apex
        // and re-evaluate the flight before stepping inside the baseline.
        if (flight.receiving() && hit.playable && hit.rise < -.20f) {
            // For a sharply dropping ball carry the stroke over the
            // table edge. The reach solver still controls hand travel.
            const float stepOver = hit.speed < 2.8f
                ? std::clamp((-1.f - hit.rise) * .26f, 0.f, .20f) : 0.f;
            const float advance = std::min(.21f + stepOver, -hit.rise * hit.speed / 9.81f);
            const auto earlier = flight.predict(state.tick * Dt, 1.56f - advance);
            if (earlier.playable) hit = earlier;
        } else if (flight.receiving() && hit.playable && hit.rise > .55f &&
                   hit.speed > 3.10f) {
            // A long, rising service needs room to crest. Recheck a
            // later contact before giving up ground behind the table.
            const float retreat = std::min(.20f, (hit.rise - .45f) * hit.speed / 9.81f);
            const auto later = flight.predict(state.tick * Dt, 1.56f + retreat);
            if (later.playable && later.eta > hit.eta) hit = later;
        }
        // Only commit to stepping in after seeing the preceding
        // outgoing flight and the opponent's reversal.
        // A low counter without much upward travel will sink into the
        // net from the usual strike depth. Take it over the table and
        // keep the original forecast if the earlier window has passed.
        if (flight.countering() && hit.playable && hit.rise < .58f &&
            std::abs(hit.ball.x) < .42f && hit.ball.y < .23f && hit.speed < 5.5f) {
            const float depth = 1.20f + .12f * std::clamp(hit.rise / .58f, 0.f, 1.f);
            const auto overTable = flight.predict(state.tick * Dt, depth);
            if (overTable.playable && overTable.eta < hit.eta) hit = overTable;
        }
        // The intent takes about 75 ms to reach contact. A fast ball
        // just leaving the bounce can meet an early swing against the
        // tabletop. Give the arm time by moving this interception back
        // when the delayed estimate is still rising at the low target.
        if (flight.countering() && hit.playable && hit.rise > .4f &&
            hit.ball.y < .17f && hit.speed > 4.f && hit.ball.z < 1.45f) {
            const auto rising = flight.predict(state.tick * Dt, 1.49f);
            if (rising.playable && rising.ball.y > hit.ball.y && rising.eta > hit.eta)
                hit = rising;
        }
        // When an incoming angle forces a crossover, a deeper strike
        // can buy time. Only choose a second reachable point on the same
        // observed flight. Short and falling shots keep their first target.
        if (hit.playable && std::abs(hit.ball.x) > .72f && hit.ball.y > .15f &&
            hit.speed * ability.timingError < .105f) {
            const float space = std::clamp((std::abs(hit.ball.x) - .72f)*3.f, 0.f, 1.f);
            const auto later = flight.predict(state.tick * Dt, 1.56f + 0.12f * space);
            if (later.playable && later.ball.y > .12f && later.eta > hit.eta)
                hit = later;
        }
        if (hit.playable) {
            // Leave close balls to the arm. The V1 grip is offset towards
            // +X on the near side and -X on the far side, so the time
            // available for an across-body transfer is shorter.
            // Keep weight over the planted foot on compact counters.
            // Fade the arm allowance before the wide crossover region.
            const float extra = .12f * std::clamp((.78f - std::abs(hit.ball.x)) * 5.f, 0.f, 1.f);
            // Reaching across the torso as well as over the table
            // shortens the available stroke. Step across to bring the
            // shoulder closer to the very short pickup.
            const float forward = flight.receiving()
                ? std::clamp((1.22f - hit.ball.z) * 6.f, 0.f, 1.f) : 0.f;
            const float across = -.20f + .23f * forward;
            const float reachX = sign * std::clamp(sign * hit.ball.x, across, .36f + extra);
            desiredX = std::clamp(hit.ball.x + error - reachX, -1.48f, 1.48f);
            desiredZ = sign * std::clamp(hit.ball.z + .39f, 1.52f, 2.27f);
            targetX = desiredX;
            targetZ = desiredZ;
            coastTicks = 3;
            if (!sampled && hit.eta <= .16f) {
                sampled = true;
                observePlacement(axis(hit.ball.x + error));
            }
            float gap = std::abs(desiredX - x);
            // Nearest fixed tick instead of always rounding the stroke late.
            // Check the estimated height when the blade will actually
            // arrive. A very late falling ball or an early swing on the
            // rise can otherwise trap the ball against the tabletop.
            const float dt = .075f - hit.eta;
            const float contactHeight = hit.ball.y + dt * (hit.rise - 4.905f * dt);
            const bool room = !flight.countering() || hit.ball.z > 1.55f ||
                              contactHeight >= .075f;
            // On a short serve the last reachable forecast can be
            // only a few centimetres above the table. Begin the pickup
            // earlier when the observed drop consumes that margin.
            const float pickup = flight.receiving() && hit.ball.z < 1.25f &&
                                 hit.rise < -1.f
                ? std::clamp((.13f - hit.ball.y) / -hit.rise, 0.f, .022f) : 0.f;
            if (room && hit.eta <= .078f + pickup + jitter + .5f / Hz && gap <= .70f &&
                    std::abs(hit.ball.z - sign*z) < .89f) {
                plannedDepth = hit.ball.z;
                plan(hit, gap, seen.rivalX, pressure);
                load = std::min(3.f, load + float(.12 + .35 * output.power * output.power +
                                                 .09 * std::abs(output.spin)));
                output.swing = committed = true;
                recovery = recoveryTicks;
                coastTicks = 0;
                targetX = plantX(targetX, hit.ball.x + error, x, vx);
            }
        } else if (!visible && elapsed <= coastTicks) {
            // Keep braking towards the last stance through at most three
            // missing observations. Never issue a stroke on a stale read.
            coastTicks -= elapsed;
            desiredX = targetX;
            desiredZ = targetZ;
        } else coastTicks = 0;
    }
    if (recovery > 0) {
        const int age = recoveryTicks - recovery;
        --recovery;
        // Hold the lateral plant through contact (18 ticks). A wide
        // reach can start loading the return step during follow-through.
        const float wide = std::clamp((std::abs(targetX) - .25f) * 5.f, 0.f, 1.f);
        const float release = std::clamp((age - contactTicks + 1) * .2f, 0.f, 1.f);
        desiredX = targetX + (desiredX - targetX) * wide * release;
        desiredZ = targetZ;
    }
    move(desiredX - x, desiredZ - z);
    return output;
}
} // namespace tt::ai
