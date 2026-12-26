// Requires the engine, ball, paddle and opponent departments. Validate the
// complete public score stream without assuming who wins a particular point.
#include "engine/engine.hpp"
#include "match/report.hpp"
#include "match/review.hpp"
#include <cstdio>
#include <cstdlib>
#include <cstring>

using namespace tt;
#define REQUIRE(x) do { if (!(x)) { \
    std::fprintf(stderr, "seed %u tick %u failed at line %d: %s\n", \
                 seed, state.tick, __LINE__, #x); std::abort(); } } while (0)

// The reason describes the point, not necessarily the raw contact. Some
// physics packets include contacts after the rules have ended play.
const char* finishName(match::Reason reason) {
    switch (reason) {
    case match::Reason::Obstruction: return "obstruction";
    case match::Reason::BadReturn: return "bad-return";
    case match::Reason::NoReturn: return "no-return";
    case match::Reason::BadServe: return "service-fault";
    default: return "other";
    }
}

int main(int argc, char** argv) {
    const bool stress = argc == 2 && std::strcmp(argv[1], "--stress") == 0;
    if (argc != 1 && !stress) return 2;
    const unsigned matches = stress ? 128 : 16;
    for (unsigned seed = 0; seed < matches; ++seed) {
        Snapshot state{};
        engine::Components components;
        engine::initialize(state, components, seed);
        match::Report<> report(components.rules);
        match::RecentRallies<2> recent;
        int games[2]{}, points[2]{};
        unsigned rallies = 0, served[2]{}, held[2]{}, received[2]{};
        int server = -1;
        unsigned contacts = 0, counted = 0, excluded = 0;
        match::Replay longest{};
        bool between = false;
        while (state.tick < 300000 && state.phase != Phase::match) {
            InputCommand command{};
            command.serve = state.phase == Phase::ready && state.server == 0;
            command.swing = (state.tick + 1) % 43 == 0;
            command.power = 0.55;
            Events events{};
            REQUIRE(engine::tick(state, components, command, events));
            const auto expected = components.rules.lastRally().end == state.tick
                ? match::Observation::Recorded : match::Observation::Unchanged;
            REQUIRE(report.poll(components.rules) == expected);
            REQUIRE(report.poll(components.rules) == match::Observation::Unchanged);
            if (expected == match::Observation::Recorded) {
                const auto& r = components.rules.lastRally();
                const auto call = match::archivedCue(r);
                REQUIRE(call);
                REQUIRE(recent.record(r));
                REQUIRE(match::rulingMatches(r, state, events));
                const auto cut = recent.select(0, 0, state.tick, 3 * Hz);
                REQUIRE(cut && cut->belongsTo(r));
                if (const auto* previous = recent.at(1)) REQUIRE(!cut->contains(previous->end));
                std::printf("call %u %u %u %u %u %u %u %u %u %u %u %u %u %u %u\n",
                            seed, state.tick, r.after.game, r.bestOf, unsigned(r.after.server),
                            unsigned(call->first), call->firstPoints, call->secondPoints,
                            unsigned(call->signalServer), unsigned(call->gamePoint),
                            unsigned(call->matchPoint), unsigned(call->levelAtDeuce),
                            unsigned(call->raiseHand), unsigned(r.gameWon), unsigned(r.matchWon));
            }
            if (between && state.phase == Phase::ready) {
                points[0] = points[1] = 0;
                between = false;
            }
            for (int i = 0; i < events.count; ++i) {
                const auto& e = events.items[i];
                if (e.kind == Kind::serve) {
                    server = e.side;
                    contacts = excluded = 0;
                }
                if (e.kind == Kind::paddle) {
                    ++contacts;
                    const auto& current = components.rules.live()
                        ? components.rules.currentRally() : components.rules.lastRally();
                    // Only compare at the end of a tick's physical batch.
                    bool more = false;
                    for (int j = i + 1; j < events.count; ++j)
                        more |= events.items[j].kind == Kind::paddle;
                    if (!more) {
                        REQUIRE(contacts >= current.strokes + excluded);
                        if (contacts > current.strokes + excluded) {
                            excluded = contacts - current.strokes;
                            std::printf("skip %u %u %u %u\n", seed, state.tick,
                                        contacts, current.strokes);
                        }
                    }
                }
                if (e.kind == Kind::point) {
                    REQUIRE(server == 0 || server == 1);
                    counted += contacts;
                    const auto& decision = components.rules.lastRally();
                    REQUIRE(decision.strokes + excluded == contacts);
                    if (contacts > decision.strokes) {
                        std::printf("extra %u %u %u %u %s\n", seed, state.tick, contacts,
                                    decision.strokes, finishName(decision.reason));
                    }
                    std::printf("shots %u %u %u\n", seed, state.tick, decision.strokes);
                    if (decision.receiverBounce && (!longest.id || longest.returns < decision.returns))
                        longest = decision;
                    ++served[server];
                    if (e.side == server) ++held[server];
                    else ++received[e.side];
                    server = -1;
                    ++points[e.side];
                    ++rallies;
                }
                if (e.kind == Kind::game) {
                    REQUIRE(points[e.side] >= 11 && points[e.side] - points[1-e.side] >= 2);
                    ++games[e.side];
                    const auto* line = report.game(games[0] + games[1]);
                    REQUIRE(line && line->points.a == unsigned(points[0]) &&
                            line->points.b == unsigned(points[1]));
                    between = true;
                }
                if (e.kind == Kind::match) REQUIRE(games[e.side] == 3);
            }
            for (int side : {0, 1}) {
                const auto player = static_cast<match::Player>(side);
                REQUIRE(report.totals().servicePoints.get(player) == served[side]);
                REQUIRE(report.totals().serviceWon.get(player) == held[side]);
                REQUIRE(report.totals().receiveWon.get(player) == received[side]);
                REQUIRE(state.games[side] == games[side]);
                REQUIRE(state.score[side] == points[side]);
            }
            if (state.phase == Phase::ready) {
                const int count = points[0] + points[1];
                const int serviceChanges = count < 20 ? count / 2 : count;
                REQUIRE(state.server == int((seed + games[0] + games[1] + serviceChanges) % 2));
            }
        }
        REQUIRE(state.phase == Phase::match && (games[0] == 3 || games[1] == 3));
        REQUIRE(report.totals().points.total() == rallies);
        REQUIRE(report.winner() == (games[0] == 3 ? match::Player::A : match::Player::B));
        const auto& stats = report.totals();
        REQUIRE(stats.strokes <= counted && stats.returns <= stats.strokes);
        REQUIRE(bool(stats.longest) == bool(longest.id));
        if (longest.id) {
            REQUIRE(stats.longest->attempt == longest.id);
            REQUIRE(stats.longest->begin == longest.begin && stats.longest->end == longest.end);
            REQUIRE(stats.longest->winner == longest.winner && stats.longest->returns == longest.returns);
        }
        std::printf("contacts=%u strokes=%u returns=%u longest=%u\n", counted,
                    unsigned(stats.strokes), unsigned(stats.returns), longest.returns);
        std::printf("card %u %u %u %u %u %u %u %u %u %u %u", seed, state.tick,
                    stats.mostStrokes, unsigned(stats.points.a), unsigned(stats.points.b),
                    unsigned(stats.servicePoints.a), unsigned(stats.servicePoints.b),
                    unsigned(stats.serviceWon.a), unsigned(stats.serviceWon.b),
                    unsigned(stats.bestRun.a), unsigned(stats.bestRun.b));
        for (unsigned g = 1; g <= report.games().total(); ++g) {
            const auto& line = *report.game(g);
            std::printf(" %u %u", unsigned(line.points.a), unsigned(line.points.b));
        }
        std::puts("");
        const auto& gp = report.totals().gamePoints;
        const auto& mp = report.totals().matchPoints;
        REQUIRE(gp.converted.total() == report.games().total());
        REQUIRE(mp.converted.total() == 1);
        REQUIRE(gp.chances.total() == gp.converted.total() + gp.saved.total());
        REQUIRE(mp.chances.total() == 1 + mp.saved.total());
        std::printf("game_saves=%u match_saves=%u\n",
                    unsigned(gp.saved.total()), unsigned(mp.saved.total()));
        std::printf("served=%u/%u held=%u/%u received=%u/%u\n",
                    served[0], served[1], held[0], held[1], received[0], received[1]);
        std::printf("seed=%u ticks=%u points=%u games=%d-%d\n",
                    seed, state.tick, rallies, games[0], games[1]);
    }
}
