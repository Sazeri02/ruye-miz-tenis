// Combine the sampled physical contact packet with controlled match contexts.
// In these scenarios the actor is allowed to play after the service bounce.
#include "edge.hpp"
#include "match/studio.hpp"
#include <cassert>
#include <cstdio>

using namespace tt;
using match::Action;
using match::Player;

static match::Match prepare(int actor,int extra) {
    const auto receiver=Player(actor);
    const auto winner=match::other(receiver);
    const bool closing=extra>1;
    // Ten points rotate service five times.
    match::Match rules({extra==3 ? 1u : 3u,closing ? receiver : winner});
    unsigned tick=0;
    auto send=[&](Action action, Player p=Player::None) {
        const match::Toss valid{180,true,true,true,true,true,true,true,true};
        auto result=rules.apply({++tick,action,p,valid});
        assert(result.accepted());
        return result;
    };
    auto serve=[&](){
        const auto server=rules.score().server;
        send(Action::TossBall,server);
        send(Action::Strike,server);
        send(Action::TopBounce,server);
        send(Action::TopBounce,match::other(server));
    };
    if (closing) for (int i=0; i<10; i++) {
        if (rules.score().server==winner) {
            serve();
        } else {
            send(Action::TossBall,rules.score().server);
            send(Action::Strike,rules.score().server);
        }
        const auto result=send(Action::Out);
        assert(result.winner==winner);
    }
    serve();
    assert(rules.nextHitter()==receiver);
    return rules;
}

static void inspect(int actor,int shift) {
    auto [start,end]=reference::sample(actor,shift);
    Events packet{};
    if (!engine::contacts(start,end,packet)) return;
    for (int extra=1;extra<=3;++extra) {
        auto rules=prepare(actor,extra);
        auto state=end;
        auto events=packet;
        const auto decision=match::consumeContacts(rules,state,events,nullptr,
            match::Flight::Unknown,match::View::FollowA);
        if (decision.ok()) {
            assert(decision.last.rallyEnded());
            assert(events.count==packet.count+extra);
            assert(events.items[packet.count].kind==Kind::point);
            assert(events.items[packet.count].side==1-actor);
            if (extra>1) assert(events.items[packet.count+1].kind==Kind::game);
            if (extra>2) assert(events.items[packet.count+2].kind==Kind::match);
        } else {
            assert(decision.status==match::Status::Overflow);
            assert(events.count==packet.count && rules.live());
        }
        std::printf("%d,%d,%d,%d,%d\n",actor,shift*100,packet.count,extra,int(decision.ok()));
    }
}

int main() {
    std::puts("side,offset_um,physical,awards,accepted");
    for (int actor=0;actor<2;++actor)
        for (int shift=-20;shift<=20;++shift)
            inspect(actor,shift);
}
