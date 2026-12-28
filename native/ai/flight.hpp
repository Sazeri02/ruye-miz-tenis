#pragma once

#include <algorithm>
#include <array>
#include <cmath>

namespace tt::ai::detail {

// Observer coordinates, metres. Origin on the table at the net centre.
// +z towards the receiver, y upwards. No access to simulation velocity or spin.
struct Position {
    float x{}, y{}, z{};
};

struct Sighting {
    double seconds{};
    Position ball{};
    float rivalX{};
};

struct Intercept {
    Position ball{};
    float eta{};       // time remaining at the decision, not at the delayed observation
    float speed{};     // estimated incoming depth speed
    float spinCue{};   // apparent kick after bounce, not measured angular velocity
    bool playable{};
    float rise{};      // predicted vertical speed at this intercept, m/s
    float drift{};     // lateral speed from the same delayed position fit, m/s
};

class Flight {
    static constexpr float surface = .020f;
    static constexpr float drag = .12f; // approximate drag per metre in the observer
    static constexpr float gravity = 9.81f;
    static constexpr float step = 1.f / 240;
    std::array<Sighting, 16> history{};
    int count{};
    int bounces{};
    float priorDepthSpeed{};
    float spinCue{};
    bool falling{};
    float speedBeforeBounce{};
    int sinceBounce{};
    bool serverBounce{}, exchange{};
    float observedLoss{};
    bool sawGrip{};

    // Downward curvature beyond gravity and drag provides a visual cue for
    // a fast kick. Fit two separated slopes over the clean observation span.
    float dip(Position velocity) const {
        if (count < 10) return 0.f;
        const auto& a = history[count - 10];
        const auto& b = history[count - 7];
        const auto& c = history[count - 4];
        const auto& d = history[count - 1];
        // A delivery gap distorts unequal slope baselines.
        if (d.seconds - a.seconds > .040) return 0.f;
        float early = (b.ball.y - a.ball.y) / float(b.seconds - a.seconds);
        float late = (d.ball.y - c.ball.y) / float(d.seconds - c.seconds);
        float slope = (late - early) / float(c.seconds - a.seconds);
        float dragY = drag * velocity.z * .5f * (early + late);
        return std::clamp((-gravity - dragY - slope) * 1.8f, 0.f, 1.f);
    }

    Position estimate() const {
        const auto& last = history[count - 1];
        Position velocity{};
        float weight = 0;
        // Linear fit through the latest position. Correct gravity before fitting
        // and apply a first-order drag correction at the mean sample age.
        float age = 0;
        for (int i = count - 2; i >= 0; --i) {
            float dt = static_cast<float>(last.seconds - history[i].seconds);
            if (dt > .037f) break;
            const auto& p = history[i].ball;
            velocity.x += (last.ball.x - p.x) * dt;
            velocity.y += (last.ball.y - p.y - gravity * dt * dt * .5f) * dt;
            velocity.z += (last.ball.z - p.z) * dt;
            weight += dt * dt;
            age += dt * dt * dt;
        }
        if (weight < 1e-7f) return {};
        float vz = velocity.z / weight;
        float scale = (1.f - drag * std::abs(vz) * age / weight * .5f) / weight;
        return {velocity.x * scale, velocity.y * scale, velocity.z * scale};
    }

public:
    // Returns +1 on an observed incoming reversal, -1 on outgoing, else 0.
    int observe(Sighting frame) {
        if (count == 0) {
            history[count++] = frame;
            return 0;
        }
        const auto prev = history[count - 1];
        const float dt = static_cast<float>(frame.seconds - prev.seconds);
        if (dt <= 0) return 0;
        const float dz = (frame.ball.z - prev.ball.z) / dt;
        const float dy = (frame.ball.y - prev.ball.y) / dt;
        int reversal = 0;
        if ((dz > .6f && priorDepthSpeed <= 0.f) || (dz < -.6f && priorDepthSpeed >= 0.f)) {
            reversal = dz > 0 ? 1 : -1;
            exchange = reversal > 0 && priorDepthSpeed < 0.f;
            bounces = 0;
            sinceBounce = 0;
            serverBounce = false;
            spinCue = 0;
            falling = false;
            count = 1;
            history[0] = prev;
        }
        // A visible service bounce supplies extra evidence of a low, slow
        // flight. It can also be the first observed sample after a cut.
        if (dz > .6f && prev.ball.z < 0 && prev.ball.y < .048f && dy > .08f)
            serverBounce = true;
        if (falling && dy > .08f && prev.ball.y < .105f &&
            prev.ball.z * dz > 0 && std::abs(dz) > .6f) {
            ++bounces;
            // Either segment touching the sampled minimum can straddle
            // impact. Compare clean segments on both sides of that interval.
            speedBeforeBounce = priorDepthSpeed;
            if (count >= 3) {
                const auto& a = history[count - 3];
                const auto& b = history[count - 2];
                speedBeforeBounce = (b.ball.z - a.ball.z) / float(b.seconds - a.seconds);
            }
            sinceBounce = 1;
            // Do not fit a single curve through an impulse.
            count = 1;
            history[0] = prev;
            falling = false;
        } else if (sinceBounce && sinceBounce < 4) {
            ++sinceBounce;
            if (sinceBounce == 2) {
                float ratio = dz / std::max(.6f, speedBeforeBounce);
                if (dz > 0) spinCue = std::clamp((ratio - .92f) * 4.f, -1.f, 1.f);
                // Infer a bounded rolling/sliding loss from either visible
                // half of the rally. Keep some uncertainty about the next spin.
                if (std::abs(speedBeforeBounce) > 1 && dy > .4f) {
                    float loss = std::clamp((std::abs(speedBeforeBounce) - std::abs(dz))
                                            / dy * .88f, .04f, .46f);
                    observedLoss = sawGrip ? .6f * observedLoss + .4f * loss : loss;
                    sawGrip = true;
                }
                // Refit from the first fully post-impact segment.
                count = 1;
                history[0] = prev;
            }
        }
        if (dy < -.08f) falling = true;
        if (std::abs(dz) > .6f) priorDepthSpeed = dz;
        if (count == static_cast<int>(history.size())) {
            std::move(history.begin() + 1, history.end(), history.begin());
            --count;
        }
        history[count++] = frame;
        return reversal;
    }

    // A visible bounce in the server's half identifies a service.
    bool receiving() const { return serverBounce; }
    bool countering() const { return exchange && !serverBounce; }

    // Estimate lateral movement only from delayed observations. A bounce
    // or a tracking gap may leave too little history for a reliable read.
    float rivalSpeed() const {
        if (count < 9) return 0.f;
        const auto& first = history[count - 9];
        const auto& last = history[count - 1];
        const float elapsed = float(last.seconds - first.seconds);
        if (elapsed <= 0.f || elapsed > .05f) return 0.f;
        const float speed = (last.rivalX - first.rivalX) / elapsed;
        return std::abs(speed) <= 4.5f ? speed : 0.f;
    }

    // Optional lateral cue for an uncertain crossing. Zero means no shift.
    // Only a playable intercept authorizes the ordinary stroke path.
    Intercept predict(double now, float contactDepth, float* prepareX = nullptr) const {
        if (prepareX) *prepareX = 0;
        if (count < (sinceBounce == 2 ? 2 : 3) || bounces > 1 || priorDepthSpeed <= 0) return {};
        auto p = history[count - 1].ball;
        auto v = estimate();
        if (v.z < .6f || v.z > 35.f || std::abs(v.x) > 30 || std::abs(v.y) > 20) return {};
        float age = static_cast<float>(now - history[count - 1].seconds);
        int hits = bounces;
        bool service = serverBounce;
        bool marginal = false;
        float curve = service && !hits ? dip(v) : 0.f;
        Intercept best{};
        float bestCost = 100.f;
        for (int i = 1; i <= 240; ++i) {
            const float oldZ = p.z;
            const float air = 1.f - drag * std::sqrt(v.x*v.x + v.y*v.y + v.z*v.z) * step;
            p.x += v.x * step;
            p.z += v.z * step;
            p.y += (v.y - gravity * step * .5f) * step;
            v = {v.x * air, v.y * air - gravity * step, v.z * air};
            if (oldZ < 0 && p.z >= 0 && p.y < .17f && std::abs(p.x) < .92f) {
                // Allow one ball radius of uncertainty at the tape for
                // a footwork cue only. Never relax stroke eligibility.
                if (!prepareX || p.y < .17f - surface) break;
                marginal = true;
            }
            if (p.y <= surface && v.y < 0) {
                if (std::abs(p.x) > .7625f || std::abs(p.z) > 1.37f || hits) break;
                if (p.z > 0) ++hits;
                else service = true;
                p.y = surface + (surface - p.y) * .88f;
                // Approximate sliding loss for a steep incoming service.
                // Unknown rally spin retains a conservative rebound prior.
                float loss = service ? .33f : .15f + .45f * observedLoss;
                float kick = service || sawGrip
                    ? std::clamp(1.f + loss * v.y / v.z, .64f, .96f) : .92f;
                if (service && !hits) curve = 0.f;
                kick += curve * (1.08f - kick);
                v.y *= -.88f;
                v.x *= kick;
                v.z *= kick;
            }
            if (p.z > contactDepth + .36f) break;
            const float eta = i * step - age;
            if (hits != 1 || eta < -.02f || p.y < .075f || p.y > .72f || p.z < .62f) continue;
            float cost = std::abs(p.z - contactDepth) + .5f * std::abs(p.y - .24f);
            if (cost < bestCost) {
                bestCost = cost;
                best = {p, eta, v.z, spinCue, true, v.y, v.x};
            }
        }
        if (marginal) {
            if (best.playable) *prepareX = best.ball.x;
            return {};
        }
        return best;
    }
};

} // namespace tt::ai::detail
