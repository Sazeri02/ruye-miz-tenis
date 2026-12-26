// Optional cross-department fixture. Compile alongside native/match/src/studio.cpp.
#include "match/studio.hpp"
#include <cstdio>
#include <cstdlib>

using namespace tt::match;

int main() {
    Match rules({3});
    tt::Snapshot snapshot{};
    auto send = [&](Action action, Player player = Player::None) {
        tt::Events events{};
        const auto decision = rules.apply({++snapshot.tick, action, player});
        if (!publish(rules, decision, snapshot, events)) std::abort();
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            auto kind = e.kind == tt::Kind::game ? "game" : e.kind == tt::Kind::match ? "match" : "point";
            auto phase = snapshot.phase == tt::Phase::match ? "match" :
                         snapshot.phase == tt::Phase::game ? "game" : "point";
            std::printf("%u %s %d %s %d %d %d %d\n", e.tick, kind, e.side, phase,
                        snapshot.score[0], snapshot.score[1], snapshot.games[0], snapshot.games[1]);
        }
    };
    for (int game = 0; game < 3; ++game) {
        if (game) send(Action::NextGame);
        for (int point = 0; point < 22; ++point) {
            auto winner = (point < 20 ? point % 2 : game % 2) ? Player::B : Player::A;
            send(Action::TossBall, rules.score().server);
            send(Action::PlayerNet, other(winner));
        }
    }
    return snapshot.phase == tt::Phase::match ? 0 : 1;
}
