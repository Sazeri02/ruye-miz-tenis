// Compile with the live engine, opponent, ball, paddle and match modules.
#include "engine/replay.hpp"
#include "match/service_review.hpp"
#include "match/report.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>

using namespace tt;
#define REQUIRE(x) do { if (!(x)) { \
    std::fprintf(stderr, "seed %u tick %u failed at line %d: %s\n", \
                 seed, state.tick, __LINE__, #x); std::abort(); } } while (0)

// Inject one umpire interruption in each live phase. This fixture owns
// only the test world. A real engine adapter must clear its stroke and
// toss state, and record the interruption alongside its command history.
void interrupted(engine::Replay<>& history) {
    unsigned interruptions = 0, points = 0, unverifiable = 0;
    for (unsigned seed = 0; seed < 4; ++seed) {
        Snapshot state{};
        engine::Components world;
        engine::initialize(state, world, seed);
        match::Report<> report(world.rules);
        history.reset(state, world);
        const match::Phase stages[] = {
            match::Phase::Tossing, match::Phase::ServerBounce, match::Phase::ReceiverBounce,
            match::Phase::Playable, match::Phase::ReturnFlight
        };
        unsigned stage = 0;
        int retry = -1;
        while (state.phase != Phase::match && state.tick < 300000) {
            InputCommand input{};
            input.serve = state.phase == Phase::ready && state.server == 0;
            input.power = .55;
            input.swing = (state.tick + 1) % 43 == 0;
            const auto prior = state;
            Events events{};
            REQUIRE(engine::tick(state, world, input, events));
            if (retry >= 0 && world.pauseTicks) {
                REQUIRE(state.phase == Phase::point);
                REQUIRE(!world.command[1].serve && !input.serve);
            }
            if (retry >= 0 && world.rules.live()) {
                REQUIRE(state.server == retry);
                retry = -1;
            }
            if (stage < std::size(stages) && world.rules.phase() == stages[stage]) {
                const int count = events.count;
                retry = state.server;
                const auto call = match::interruptPlay(world.rules, state, events);
                REQUIRE(call.ok() && call.last.call == match::Call::Let);
                REQUIRE(call.last.reason == match::Reason::Interruption);
                REQUIRE(events.count == count + 1 && events.items[count].kind == Kind::let);
                REQUIRE(events.items[count].side == retry && events.items[count].tick == state.tick);
                REQUIRE(state.score[0] == prior.score[0] && state.score[1] == prior.score[1]);
                REQUIRE(state.phase == Phase::point && state.server == retry);
                REQUIRE(!match::interruptPlay(world.rules, state, events).ok());
                world.toss.reset();
                for (auto& stroke : world.stroke) stroke = {};
                world.pauseTicks = Hz;
                engine::Checkpoint checkpoint{};
                checkpoint.components = world;
                checkpoint.clock.tick = state.tick;
                checkpoint.previous = prior;
                checkpoint.current = state;
                engine::Simulation simulation(seed);
                REQUIRE(simulation.restore(checkpoint));
                state = simulation.current();
                world = simulation.save().components;
                ++stage;
                ++interruptions;
            }
            REQUIRE(history.record(input, state, world));
            const auto& r = world.rules.lastRally();
            if (r.end != state.tick) continue;
            REQUIRE(report.record(world.rules));
            REQUIRE(match::rulingMatches(r, state, events));
            if (r.reason == match::Reason::Interruption) {
                Snapshot replay{};
                Events calls{};
                REQUIRE(history.read(state.tick, 1, replay, calls));
                REQUIRE(!match::rulingMatches(r, replay, calls));
                match::RecentRallies<2> archive;
                REQUIRE(archive.record(r));
                REQUIRE(archive.select(0, history.oldest(), state.tick));
                auto read = [&](unsigned tick, Snapshot& frame, Events& out) {
                    return history.read(tick, 1, frame, out);
                };
                REQUIRE(!archive.selectVerified(0, history.oldest(), state.tick, read));
                auto recorded = [&](unsigned tick, Snapshot& frame, Events& out) {
                    if (state.tick != tick) return false;
                    frame = state;
                    out = events;
                    return true;
                };
                REQUIRE(archive.selectVerified(0, history.oldest(), state.tick, recorded));
                ++unverifiable;
            }
            points += r.call == match::Call::Point;
        }
        REQUIRE(stage == std::size(stages) && retry == -1 && state.phase == Phase::match);
        REQUIRE(report.totals().lets >= stage);
        REQUIRE(report.winner() == world.rules.lastRally().winner);
    }
    if (unverifiable != interruptions) std::abort();
    std::printf("unrecorded_interventions_rejected=%u\n", unverifiable);
    std::printf("interruptions=%u resumed_points=%u\n", interruptions, points);
}

// Start with a real serve and deliberately vary the approach just before
// the net. All subsequent contacts, landing decisions and retries go through
// the normal engine. Do not count these probes as ordinary player serves.
void netServices() {
    unsigned touched = 0, faults = 0, lets = 0, retries = 0;
    for (unsigned seed = 0; seed < 2; ++seed) {
        Snapshot state{};
        engine::Components world;
        engine::initialize(state, world, seed);
        for (int i = 0; i < 500 && world.rules.phase() != match::Phase::ReceiverBounce; ++i) {
            InputCommand c{};
            c.serve = true;
            Events events{};
            REQUIRE(engine::tick(state, world, c, events));
        }
        REQUIRE(world.rules.phase() == match::Phase::ReceiverBounce);
        for (const double speed : {3., 4., 5., 6.}) {
            for (const double height : {.86, .926, .927, .928, .929, .930, .931, .932, .933}) {
                auto test = world;
                auto s = state;
                const int sign = seed ? -1 : 1;
                s.ball = {{0, height, sign*.05}, {0, 0, -sign*speed}, {}};
                unsigned netTick = 0, awards = 0, replay = 0;
                for (int i = 0; i < 900 && test.rules.live(); ++i) {
                    Events events{};
                    REQUIRE(engine::tick(s, test, {}, events));
                    for (int j = 0; j < events.count; ++j) {
                        const auto& e = events.items[j];
                        if (e.kind == Kind::net) netTick = e.tick;
                        awards += e.kind == Kind::point;
                        replay += e.kind == Kind::let;
                    }
                }
                const auto& r = test.rules.lastRally();
                REQUIRE(!test.rules.live() && r.end == s.tick && r.serverBounce);
                if (!netTick || r.strokes > 1) continue;
                ++touched;
                const auto cut = match::clip(r, 0, s.tick);
                REQUIRE(cut);
                const auto marker = match::focus(r, *cut);
                REQUIRE(marker && marker->kind == Kind::net && marker->tick == netTick);
                if (!r.receiverBounce && r.reason == match::Reason::BadServe) {
                    REQUIRE(awards == 1 && !replay && s.score[1-seed] == 1);
                    ++faults;
                    continue;
                }
                REQUIRE(!awards && replay == 1 && r.reason == match::Reason::NetServe);
                REQUIRE(s.score[0] == 0 && s.score[1] == 0 && s.server == int(seed));
                REQUIRE(s.phase == Phase::point && test.pauseTicks == Hz);
                ++lets;
                for (int i = 0; i < 3*Hz && !test.rules.live(); ++i) {
                    InputCommand c{};
                    c.serve = s.phase == Phase::ready && !seed;
                    Events events{};
                    REQUIRE(engine::tick(s, test, c, events));
                    for (int j = 0; j < events.count; ++j) {
                        if (events.items[j].kind != Kind::serve) continue;
                        REQUIRE(events.items[j].side == int(seed));
                        ++retries;
                    }
                }
                REQUIRE(test.rules.live() && test.rules.currentRally().id == 2);
            }
        }
    }
    if (!lets || !faults || lets != retries || touched != lets + faults) std::abort();
    std::printf("service_net=%u lets=%u faults=%u retried=%u\n", touched, lets, faults, retries);
}

// Branch each live match-point toss at its release, preserving the
// uninterrupted world and the caller's report. A replay or officiating
// observer must never overwrite the original terminal outcome.
void forkMatchPoint(unsigned seed, Snapshot state, const Snapshot& previous,
                    engine::Components world, match::Report<> report, Events events) {
    const auto prior = world.rules.score();
    const auto server = prior.server;
    const auto opportunities = report.totals().matchPoints.chances.total();
    const auto attempt = world.rules.currentRally().id;
    const auto hold = match::interruptPlay(world.rules, state, events);
    REQUIRE(hold.ok() && hold.last.call == match::Call::Let);
    REQUIRE(report.record(world.rules));
    REQUIRE(report.totals().matchPoints.chances.total() == opportunities);
    REQUIRE(report.winner() == match::Player::None);
    world.toss.reset();
    for (auto& stroke : world.stroke) stroke = {};
    world.pauseTicks = Hz;
    engine::Checkpoint checkpoint{};
    checkpoint.components = world;
    checkpoint.clock.tick = state.tick;
    checkpoint.previous = previous;
    checkpoint.current = state;
    engine::Simulation simulation(seed);
    REQUIRE(simulation.restore(checkpoint));
    REQUIRE(simulation.save().components.rules.lastRally().reason == match::Reason::Interruption);
    simulation.pause(true);
    const auto input = [&](std::uint32_t) {
        InputCommand c{};
        c.serve = simulation.current().phase == Phase::ready && simulation.current().server == 0;
        return c;
    };
    const auto observe = [&](const Snapshot& frame, const Events& batch) {
        REQUIRE(frame.score[0] == state.score[0] && frame.score[1] == state.score[1]);
        REQUIRE(frame.games[0] == state.games[0] && frame.games[1] == state.games[1]);
        REQUIRE(frame.server == static_cast<int>(server));
        for (int i = 0; i < batch.count; ++i)
            REQUIRE(batch.items[i].kind == Kind::serve);
    };
    REQUIRE(simulation.frame(3000000000ULL, input, observe).steps == 0);
    simulation.pause(false);
    for (int i = 0; i < 3*Hz && simulation.current().phase != Phase::rally; ++i)
        REQUIRE(simulation.frame(4166667, input, observe).steps == 1);
    const auto retry = simulation.save();
    REQUIRE(retry.components.rules.currentRally().id == attempt + 1);
    REQUIRE(retry.components.rules.score().nearEnd == prior.nearEnd);
    REQUIRE(match::pressure(retry.components.rules.score(), 5).matchPoint ==
            match::pressure(prior, 5).matchPoint);
}

int main() {
    netServices();
    // A full history is several hundred KiB. Reuse a single test buffer
    // off the Wasm stack, resetting it with each new world.
    static engine::Replay<> history;
    interrupted(history);
    unsigned reviews = 0, frames = 0, branches = 0;
    unsigned deuceTies = 0, extended = 0, finished = 0, rotations = 0;
    unsigned reportedTies = 0, reportedPoints = 0, reportedGames = 0;
    unsigned serves = 0, landings = 0, total = 0;
    int minRise = INT32_MAX, maxRise = 0;
    for (unsigned seed = 0; seed < 16; ++seed) {
        Snapshot state{};
        engine::Components world;
        engine::initialize(state, world, seed);
        match::Report<> report(world.rules);
        history.reset(state, world);
        double release = 0, peak = 0;
        while (state.phase != Phase::match && state.tick < 300000) {
            InputCommand input{};
            input.serve = state.phase == Phase::ready && state.server == 0;
            input.swing = (state.tick + 1) % 43 == 0;
            input.power = .55;
            const auto before = state;
            Events events{};
            REQUIRE(engine::tick(state, world, input, events));
            REQUIRE(history.record(input, state, world));
            if (world.rules.currentRally().begin == state.tick &&
                match::valid(match::pressure(world.rules.score(), 5).matchPoint)) {
                forkMatchPoint(seed, state, before, world, report, events);
                ++branches;
            }
            if (world.rules.phase() == match::Phase::Tossing) {
                if (world.rules.currentRally().begin == state.tick)
                    release = peak = state.ball.position.y;
                peak = std::max(peak, state.ball.position.y);
                REQUIRE(state.ball.position.y > .78);
                REQUIRE(std::abs(state.ball.position.z) > 1.39);
            }
            const auto& last = world.rules.lastRally();
            const auto& attempt = last.end == state.tick ? last : world.rules.currentRally();
            if (attempt.serviceStrike == state.tick) {
                ++serves;
                const auto facts = attempt.strokeToss;
                REQUIRE(match::reviewToss(facts).primary == match::Reason::None);
                REQUIRE(before.ball.velocity.y < 0 && facts.falling);
                REQUIRE(facts.riseMm >= 160);
                const auto sampled = int(std::floor(1000 * (peak - release)));
                REQUIRE(facts.riseMm == sampled || facts.riseMm == sampled + 1);
                minRise = std::min(minRise, facts.riseMm);
                maxRise = std::max(maxRise, facts.riseMm);
            }
            if (last.end != state.tick) continue;
            REQUIRE(match::completed(last) && report.record(world.rules));
            Snapshot decision{};
            Events decisionEvents{};
            REQUIRE(history.read(state.tick, 1, decision, decisionEvents));
            REQUIRE(match::rulingMatches(last, decision, decisionEvents));
            if (last.call == match::Call::Point) {
                deuceTies += state.score[0] == state.score[1] && state.score[0] >= 10;
                if (before.score[0] >= 10 && before.score[1] >= 10) {
                    ++extended;
                    const int margin = std::abs(state.score[0] - state.score[1]);
                    REQUIRE(last.gameWon == (margin == 2));
                    if (last.gameWon) {
                        ++finished;
                        REQUIRE(match::pressure(last.after, 5).gamePoint == match::Player::None);
                    } else {
                        ++rotations;
                        REQUIRE(state.server == 1 - before.server);
                    }
                    Snapshot saved{};
                    Events calls{};
                    for (auto t : {last.end, last.end-1, last.end}) {
                        REQUIRE(history.read(static_cast<unsigned>(t), 1, saved, calls));
                        const auto& expected = t == last.end ? state : before;
                        REQUIRE(saved.score[0] == expected.score[0] && saved.score[1] == expected.score[1]);
                        REQUIRE(saved.server == expected.server && saved.phase == expected.phase);
                        unsigned awards = 0;
                        for (int i = 0; i < calls.count; ++i) awards += calls.items[i].kind == Kind::point;
                        REQUIRE(awards == unsigned(t == last.end));
                    }
                }
            }
            auto read = [&](match::Tick tick, Snapshot& frame, Events& events) {
                ++frames;
                return history.read(static_cast<unsigned>(tick), 1, frame, events);
            };
            if (last.begin >= history.oldest() && last.serviceStrike) {
                const auto evidence = match::serviceEvidence(last, history.oldest(), state.tick,
                                                              match::View::FollowA, read);
                REQUIRE(evidence && evidence->sampledPeak > evidence->release);
                REQUIRE(evidence->sampledPeak < evidence->contact && evidence->lastIncomingY < 0);
                REQUIRE(evidence->minEndClearanceMm > 0 && evidence->minHeightClearanceMm > 0);
                REQUIRE(std::abs(evidence->sampledRiseMm - last.strokeToss.riseMm) < 1);
                REQUIRE(evidence->ruling.primary == match::Reason::None);
                ++reviews;
            }
            landings += last.receiverBounce && last.call == match::Call::Point;
            total += last.call == match::Call::Point;
        }
        REQUIRE(state.phase == Phase::match);
        reportedTies += unsigned(report.totals().deuceTies);
        reportedPoints += unsigned(report.totals().extendedPoints.total());
        reportedGames += unsigned(report.totals().extendedGames.total());
    }
    if (deuceTies != reportedTies || extended != reportedPoints || finished != reportedGames ||
        !finished || extended != rotations + finished) std::abort();
    std::printf("deuce_ties=%u extended_points=%u rotations=%u extended_games=%u\n",
                deuceTies, extended, rotations, finished);
    if (!branches) std::abort();
    std::printf("match_point_forks=%u\n", branches);
    std::printf("reviews=%u frames=%u\n", reviews, frames);
    std::printf("points=%u serves=%u landed=%u rise=%d..%d mm\n",
                total, serves, landings, minRise, maxRise);
}
