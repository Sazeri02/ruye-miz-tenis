#include "ai/opponent.hpp"

namespace tt::ai {
namespace {
float axis(float x) { return std::clamp(x, -1.f, 1.f); }
float approach(float delta, float speed) {
    // Reserve braking distance for a diagonal stop and leave room for
    // delayed input slew. Linear approach near zero prevents foot chatter.
    float distance = std::max(0.f, std::abs(delta) - .012f);
    float velocity = std::min(13.f * distance, std::sqrt(15.f * distance));
    return std::copysign(velocity / speed, delta);
}
}

void Opponent::reset(std::uint32_t seed, Skill skill, int player) {
    ability = profile(skill);
    side = player == 0 ? 0 : 1;
    rng = seed ? seed : 0x91e10da5u;
    active = false;
    learnedX = 0;
    phase = Phase::match;
    clearPoint();
}

void Opponent::clearPoint() {
    samples = readyTicks = recovery = 0;
    flight = {};
    output = {};
    shot = Stroke::none;
    sampled = committed = served = false;
    targetX = targetZ = error = jitter = targetError = choice = 0;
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

void Opponent::plan(const detail::Intercept& hit, float gap, float rivalX, bool pressure) {
    float attack = ability.attack - (pressure ? .13f : 0.f);
    const float draw = .5f + .5f * choice;
    bool shortBall = hit.ball.z < 1.28f || hit.ball.y < .13f;
    if (shortBall || (hit.spinCue < -.35f && draw > attack)) {
        shot = Stroke::push;
        output.power = .33;
        output.spin = -.65;
    } else if (gap > .45f || hit.speed > 8.5f || (draw > attack && hit.speed > 5.f)) {
        shot = Stroke::block;
        output.power = .46;
        output.spin = .12;
    } else if (hit.ball.y > .33f && draw < attack) {
        shot = Stroke::smash;
        output.power = .90;
        output.spin = .26;
    } else {
        shot = Stroke::loop;
        output.power = .57f + .2f * attack;
        output.spin = hit.spinCue < -.15f ? .91 : .71;
    }
    // Vary a wide angle into open space with a jam at the playing elbow.
    const float line = std::abs(rivalX) > .12f ? -rivalX : -hit.ball.x;
    const float wide = std::copysign(.57f + .26f * attack, line);
    const float lane = choice < -.57f ? rivalX / .76f + .1f : wide;
    const float direction = side ? 1.f : -1.f;
    output.aimX = axis(lane + targetError);
    output.aimZ = direction * (shortBall ? .32f : .80f + .09f * choice);
}

InputCommand Opponent::step(const Snapshot& state) {
    if (active && state.tick == lastTick) return output;
    if (!active || state.tick != lastTick + 1 || state.phase != phase) clearPoint();
    active = true;
    lastTick = state.tick;
    phase = state.phase;
    output.serve = output.swing = false;
    if (phase != Phase::ready && phase != Phase::rally) return output;

    const auto& root = state.players[side].position;
    float sign = side ? -1.f : 1.f;
    const float x = static_cast<float>(root.x), z = static_cast<float>(root.z);
    float desiredX = .42f * learnedX;
    float desiredZ = sign * 1.96f;
    if (phase == Phase::ready) {
        if (state.server == side && !served && ++readyTicks >= Hz * 3 / 4) {
            served = output.serve = true;
            shot = Stroke::serve;
            output.aimX = .69f * noise();
            output.aimZ = -sign * (noise() < .3f ? .31f : .82f);
            output.power = std::abs(output.aimZ) < .5 ? .38 : .58;
            output.spin = noise() < .25f ? -.71 : .52;
        }
        move(desiredX - x, desiredZ - z);
        return output;
    }

    const auto& ball = state.ball.position;
    const int size = ability.latencyTicks + 1;
    const int slot = samples % size;
    delay[slot] = {state.tick * Dt,
        {float(ball.x), float(ball.y - .76), float(ball.z * sign)},
        float(state.players[1-side].position.x)};
    ++samples;
    if (samples >= size) {
        const auto& seen = delay[(slot + 1) % size];
        const int reversal = flight.observe(seen);
        if (reversal) {
            sampled = committed = false;
            if (reversal > 0) {
                // Error stays correlated throughout this stroke.
                error = noise() * ability.readError;
                jitter = noise() * ability.timingError;
                choice = noise();
                targetError = noise() * ability.aimError;
            }
        }
        const auto hit = flight.predict(state.tick * Dt, 1.56f);
        if (hit.playable && !committed && recovery == 0) {
            desiredX = std::clamp(hit.ball.x + error, -1.48f, 1.48f);
            desiredZ = sign * std::clamp(hit.ball.z + .39f, 1.52f, 2.27f);
            if (!sampled && hit.eta <= .16f) {
                sampled = true;
                learnedX += ability.learning * (axis(hit.ball.x + error) - learnedX);
            }
            float gap = std::abs(desiredX - x);
            // Nearest fixed tick instead of always rounding the stroke late.
            if (hit.eta <= .078f + jitter + .5f / Hz && gap <= .70f &&
                    std::abs(hit.ball.z - sign*z) < .89f) {
                const bool pressure = std::max(state.score[0], state.score[1]) >= 9 &&
                                      std::abs(state.score[0] - state.score[1]) <= 2;
                plan(hit, gap, seen.rivalX, pressure);
                output.swing = committed = true;
                recovery = 31;
                targetX = desiredX;
                targetZ = desiredZ;
            }
        }
    }
    if (recovery > 0) {
        --recovery;
        desiredX = targetX;
        desiredZ = targetZ;
    }
    move(desiredX - x, desiredZ - z);
    return output;
}
} // namespace tt::ai
