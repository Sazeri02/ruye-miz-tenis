#pragma once

#include "contracts/studio.hpp"
#include "engine/clock.hpp"
#include "engine/history.hpp"

namespace tt::engine {

inline constexpr std::uint32_t StateVersion = 1;
using FrameClock = Clock<Hz, 16>;

InputCommand sanitize(InputCommand input) noexcept;
bool valid(const Snapshot& state) noexcept;
Snapshot interpolate(const Snapshot& previous, const Snapshot& now, double alpha) noexcept;

// Adapters receive the new absolute tick and a private candidate state.
// Return false to reject the entire tick. Adapters must be deterministic
// functions of these values and must not commit external side effects.
using System = bool (*)(Snapshot&, const InputCommand&, Events&) noexcept;
struct Systems {
    System intent{};
    System pose{};
    System contact{};
    System rules{};
};

bool advance_tick(Snapshot&, const InputCommand&, Events&, Systems = {}) noexcept;

struct Checkpoint {
    std::uint32_t version{StateVersion};
    ClockState clock{};
    Snapshot previous{}, current{};
};

class Simulation {
    FrameClock clock_;
    Snapshot previous_{}, current_{};
    Systems systems_;
public:
    explicit Simulation(std::uint32_t seed = 0, Systems systems = {}) noexcept
        : systems_(systems) {
        reset(current_, seed);
        previous_ = current_;
    }

    [[nodiscard]] const Snapshot& current() const noexcept { return current_; }
    [[nodiscard]] Checkpoint save() const noexcept {
        return {StateVersion, clock_.state(), previous_, current_};
    }
    bool restore(const Checkpoint&) noexcept;
    void pause(bool paused) noexcept { clock_.pause(paused); }

    [[nodiscard]] Snapshot sample() const noexcept {
        return interpolate(previous_, current_, clock_.alpha());
    }

    // Fetch one input per simulation tick and drain events before advancing
    // again. No frame-rate-dependent repetition of edge-triggered actions.
    template<class InputAt, class OnTick>
    Advance frame(std::uint64_t ns, InputAt&& input, OnTick&& publish) noexcept {
        return clock_.advance(ns, [&](std::uint64_t tick, double) {
            if (tick > UINT32_MAX) return false;
            Events events{};
            auto candidate = current_;
            if (!advance_tick(candidate, input(static_cast<std::uint32_t>(tick)),
                              events, systems_)) return false;
            previous_ = current_;
            current_ = candidate;
            publish(static_cast<const Snapshot&>(current_), static_cast<const Events&>(events));
            return true;
        });
    }
};

} // namespace tt::engine
