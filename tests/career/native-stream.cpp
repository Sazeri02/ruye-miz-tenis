// Integration harness for department 08. Emits real scoring events from scripted contacts.
#include "match/studio.hpp"
#include <cassert>
#include <cstdio>

int main() {
    using namespace tt::match;
    Match rules;
    tt::Snapshot state{};
    unsigned changes = 0;
    auto send = [&](Action action, Player side = Player::None, Toss toss = {}) {
        const auto call = rules.apply({++state.tick, action, side, toss});
        if (call.changedEnds) ++changes;
        tt::Events events{};
        const bool published = publish(rules, call, state, events);
        assert(published);
        for (int i = 0; i < events.count; ++i) {
            const auto &e = events.items[i];
            const char* kind = e.kind == tt::Kind::match ? "match" : e.kind == tt::Kind::game ? "game" : "point";
            const char* phase = state.phase == tt::Phase::match ? "match" : state.phase == tt::Phase::game ? "game" : "point";
            std::printf("[{\"tick\":%u,\"side\":%d,\"kind\":\"%s\"},"
                        "{\"tick\":%u,\"phase\":\"%s\",\"score\":[%d,%d],\"games\":[%d,%d]}]\n",
                        e.tick, e.side, kind, state.tick, phase, state.score[0], state.score[1],
                        state.games[0], state.games[1]);
        }
    };
    auto point = [&](Player winner) {
        auto server = rules.score().server;
        send(Action::TossBall, server);
        send(Action::Strike, server, {180, true, true, true, true, true, true, true, true});
        send(Action::TopBounce, server);
        send(Action::TopBounce, other(server));
        if (winner != server) {
            send(Action::Strike, winner);
            send(Action::TopBounce, server);
        }
        send(Action::Out);
    };
    // Alternate game winners. Reach deuce twice and change ends at five in the fifth.
    const int losingScores[] = {9, 8, 11, 9, 12};
    for (int game = 0; game < 5; ++game) {
        if (game) send(Action::NextGame);
        const auto winner = game % 2 ? Player::B : Player::A;
        const int low = losingScores[game];
        for (int i = 0; i < low; ++i) {
            point(winner);
            point(other(winner));
        }
        for (int i = low; i < (low >= 10 ? low + 2 : 11); ++i) point(winner);
    }
    assert(changes == 5 && state.games[0] == 3 && state.games[1] == 2);
}
