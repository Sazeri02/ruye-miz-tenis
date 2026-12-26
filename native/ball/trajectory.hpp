#pragma once

#include "ball/solver.hpp"

namespace tt::ball {

enum class Outcome { contact, horizon, failure };

struct Prediction {
    Outcome outcome;
    Contact first; // seconds from the initial state, valid only for contact
};

// Stop at the first physical event to compare competing launch hypotheses.
// Stop on floor exit. No rule decisions, floor rebound or paddle response.
inline Prediction predictFirst(State b, std::uint32_t horizonTicks, const Model& m = {}) {
    if (!detail::valid(b)) return {Outcome::failure,{}};
    for (std::uint32_t tick=0; tick<horizonTicks; ++tick) {
        const auto r = advance(b,m);
        if (r.exhausted || !detail::valid(b)) return {Outcome::failure,{}};
        if (r.count) {
            auto c = r.contacts[0];
            c.seconds += tick*fixedStep;
            return {Outcome::contact,c};
        }
        if (b.position.y < radius && b.velocity.y <= 0) break;
    }
    return {Outcome::horizon,{}};
}

// Predict the unopposed flight from a known post-tick state. Sample times
// are seconds after that state. Keep the cursor on whole ticks so extra
// observations (or missing frames) cannot change subsequent predictions.
class Trajectory {
    State anchor_;
    Model model_;
    std::uint32_t tick_{};
    std::uint32_t horizon_;
    double last_{};

public:
    explicit Trajectory(State start, std::uint32_t horizonTicks, const Model& m = {})
        : anchor_(start), model_(m), horizon_(horizonTicks) {}

    // Monotonic reads, including repeated timestamps. Stop at the first
    // outside intervention (e.g. paddle contact) and seed a new trajectory.
    [[nodiscard]] bool sample(double seconds, State& output) {
        if (!(seconds >= last_ && seconds <= horizon_*fixedStep)) return false;
        if (!detail::valid(anchor_)) return false;
        auto tick = tick_;
        auto anchor = anchor_;
        while (tick < horizon_ && (tick+1)*fixedStep <= seconds) {
            if (advance(anchor,model_).exhausted || !detail::valid(anchor)) return false;
            ++tick;
        }
        auto result = anchor;
        const auto residual = std::min(fixedStep,seconds - tick*fixedStep);
        if (residual > 0 && advance(result,model_,residual).exhausted) return false;
        if (!detail::valid(result)) return false;
        anchor_ = anchor;
        tick_ = tick;
        last_ = seconds;
        output = result;
        return true;
    }
};

} // namespace tt::ball
