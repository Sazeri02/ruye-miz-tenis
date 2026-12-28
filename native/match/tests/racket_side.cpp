// A v1 paddle event identifies the actor, even on the opponent's half.
// Exercise the raw adapter without changing the stricter typed strike API.
#include "match/review.hpp"
#include <cstdio>
#include <cstdlib>

using namespace tt::match;
using tt::Kind;
constexpr Toss legal{170, true, true, true, true, true, true, true, true};
#define CHECK(condition) do { if (!(condition)) { \
    std::fprintf(stderr, "racket side line %d: %s\n", __LINE__, #condition); std::abort(); } } while (0)

void repeats(Player server, Player near, View view) {
    const auto receiver = other(server);
    const double sign = server == (view == View::FollowA ? Player::A : near) ? 1 : -1;
    Match rules({3, server, near});
    tt::Snapshot state{};
    tt::Events batch{};
    auto add = [&](Kind kind, Player side, double z) {
        batch.items[batch.count++] = {state.tick, kind, int(side), {0, .78, z}, 3};
    };
    add(Kind::serve, server, sign * 1.54);
    add(Kind::paddle, server, sign * 1.54);
    add(Kind::paddle, server, sign * 1.53);
    add(Kind::table, server, sign * .6);
    add(Kind::paddle, server, sign * .55);
    add(Kind::table, receiver, -sign * .6);
    CHECK(consumeContacts(rules, state, batch, &legal, Flight::Unknown, view).ok());
    CHECK(rules.phase() == Phase::Playable && rules.nextHitter() == receiver);
    CHECK(rules.currentRally().strokes == 1 && rules.currentRally().lastStrike == 0);
    CHECK(batch.count == 6 && batch.items[2].side == int(server));

    // Recover the correct player even when contact is across the net.
    ++state.tick;
    batch = {};
    add(Kind::paddle, server, sign * .14);
    const auto repeated = consumeContacts(rules, state, batch, nullptr, Flight::Unknown, view);
    CHECK(repeated.ok() && !repeated.last.accepted());
    CHECK(batch.count == 1 && rules.nextHitter() == receiver);
    CHECK(rules.currentRally().lastStrike == 0 && rules.currentRally().strokes == 1);
    CHECK(!rules.apply({state.tick, Action::Strike, server}).accepted());
    batch = {};
    add(Kind::paddle, receiver, sign * .12);
    add(Kind::paddle, receiver, sign * .13);
    add(Kind::table, server, sign * .5);
    CHECK(consumeContacts(rules, state, batch, nullptr, Flight::Unknown, view).ok());
    CHECK(rules.currentRally().strokes == 2 && rules.currentRally().returns == 1);
    CHECK(rules.currentRally().firstReturnStrike == 1 && rules.nextHitter() == server);
    state.tick = 0;
    batch = {};
    add(Kind::paddle, receiver, sign * .2);
    CHECK(consumeContacts(rules, state, batch).status == Status::InvalidSequence);
    // A corrupt sample must still roll back the whole batch. An umpire
    // can separately call a deliberate double strike on the same actor.
    state.tick = 2;
    batch = {};
    add(Kind::paddle, receiver, sign * .2);
    add(Kind::paddle, server, sign * .3);
    add(Kind::paddle, Player::None, sign * .2);
    CHECK(consumeContacts(rules, state, batch).status == Status::BadContact);
    CHECK(rules.phase() == Phase::Playable && rules.currentRally().strokes == 2);
    const auto call = rules.apply({state.tick, Action::DeliberateDouble, receiver});
    CHECK(call.reason == Reason::DoubleHit && call.winner == server);
}

void review(Player server, Player near) {
    const auto receiver = other(server);
    Match rules({3, server, near});
    // The reviewed point changes service. The final snapshot already
    // names the next server, who did not serve this rally.
    CHECK(rules.apply({0, Action::TossBall, server}).accepted());
    CHECK(rules.apply({0, Action::Out}).winner == receiver);
    tt::Snapshot state{};
    state.phase = tt::Phase::rally;
    state.server = int(server);
    state.score[int(receiver)] = 1;
    tt::Events events{};
    auto paddle = [&](unsigned tick, Player actor) {
        state.tick = tick;
        events = {};
        events.items[events.count++] = {tick, Kind::paddle, int(actor), {0, .95, .1}, 3};
    };
    CHECK(rules.apply({1, Action::TossBall, server}).accepted());
    paddle(2, receiver);
    CHECK(consumeContacts(rules, state, events, &legal).status == Status::InvalidSequence);
    CHECK(rules.apply({2, Action::Strike, server, legal}).accepted());
    CHECK(rules.apply({3, Action::TopBounce, server}).accepted());
    CHECK(rules.apply({4, Action::TopBounce, receiver}).accepted());
    CHECK(rules.apply({5, Action::Strike, receiver}).accepted());
    CHECK(rules.apply({6, Action::TopBounce, server}).accepted());
    CHECK(rules.apply({7, Action::Strike, server}).accepted());
    const auto call = rules.apply({8, Action::Obstruction, receiver});
    const auto& rally = rules.lastRally();
    CHECK(call.winner == server && rally.strokes == 3);
    for (unsigned tick : {2u, 5u, 7u}) {
        paddle(tick, tick == 5 ? receiver : server);
        CHECK(rallyFrameMatches(rally, state, events));
        events.items[0].side ^= 1;
        CHECK(!rallyFrameMatches(rally, state, events));
        CHECK(!rallyFrameMatches(rally, state, {}));
    }
    paddle(8, receiver);
    CHECK(publish(rules, call, state, events));
    CHECK(state.server == int(receiver) && events.items[1].side == int(server));
    CHECK(rulingMatches(rally, state, events));
    events.items[0].side ^= 1;
    CHECK(!rulingMatches(rally, state, events));
}

void obstructedLet(Player server) {
    Match rules({3, server});
    CHECK(rules.apply({1, Action::TossBall, server}).accepted());
    CHECK(rules.apply({2, Action::Strike, server, legal}).accepted());
    CHECK(rules.apply({3, Action::TopBounce, server}).accepted());
    CHECK(rules.apply({4, Action::Net}).accepted());
    tt::Snapshot state{};
    state.tick = 5;
    tt::Events events{};
    events.items[events.count++] = {5, Kind::paddle, int(other(server)), {0, 1, .3}, 2};
    const auto result = consumeContacts(rules, state, events);
    CHECK(result.ok() && result.last.reason == Reason::NetServe);
    CHECK(events.count == 2 && events.items[1].kind == Kind::let);
    CHECK(events.items[1].side == int(server) && rules.lastRally().strokes == 1);
    CHECK(rulingMatches(rules.lastRally(), state, events));
    events.items[0].side = int(server);
    CHECK(!rulingMatches(rules.lastRally(), state, events));
}

void sharedTick(Player server) {
    const auto receiver = other(server);
    Match rules({3, server});
    tt::Snapshot state{};
    tt::Events events{};
    auto add = [&](Kind kind, Player actor) {
        const double z = actor == Player::A ? .4 : -.4;
        events.items[events.count++] = {state.tick, kind, int(actor), {0, .78, z}, 3};
    };
    add(Kind::serve, server);
    add(Kind::paddle, server);
    add(Kind::table, server);
    for (auto actor : {receiver, server, receiver}) {
        add(Kind::table, actor);
        add(Kind::paddle, actor);
    }
    add(Kind::floor, server);
    add(Kind::paddle, receiver); // Dead ball cannot replace a missing strike.
    CHECK(consumeContacts(rules, state, events, &legal).ok());
    const auto& rally = rules.lastRally();
    CHECK(rally.strokes == 4 && rally.winner == server);
    CHECK(rulingMatches(rally, state, events));
    for (int index : {1, 4, 6, 8}) {
        auto corrupt = events;
        corrupt.items[index].side ^= 1;
        CHECK(!rulingMatches(rally, state, corrupt));
    }
}

int main() {
    for (auto server : {Player::A, Player::B}) {
        sharedTick(server);
        obstructedLet(server);
        for (auto near : {Player::A, Player::B}) {
            review(server, near);
            for (auto view : {View::FixedCourt, View::FollowA})
                repeats(server, near, view);
        }
    }
    std::puts("racket sides verified");
}
