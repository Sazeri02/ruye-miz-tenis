// Combine the sampled physical contact packet with controlled match contexts.
// In these scenarios the actor is allowed to play after the service bounce.
#include "edge.hpp"
#include "match/studio.hpp"
#ifdef NDEBUG
#error "Run scoring diagnostics with assertions enabled"
#endif
#include <cassert>
#include <cstring>
#include <cstdio>
#include <algorithm>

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

struct DecisionTrace {
    int decisive{};
    Events packet{};
    Snapshot state{};
};

static DecisionTrace find_end(match::Match rules, Snapshot state, const Events& raw) {
    DecisionTrace trace;
    for (int i=0; i<raw.count; ++i) {
        Events step{};
        step.items[step.count++]=raw.items[i];
        const auto decision=match::consumeContacts(rules,state,step,nullptr,
            match::Flight::Unknown,match::View::FollowA);
        assert(decision.ok());
        assert(trace.packet.count+step.count<=16);
        for (int j=0; j<step.count; ++j) trace.packet.items[trace.packet.count++]=step.items[j];
        if (decision.last.rallyEnded()) {
            trace.decisive=i+1;
            trace.state=state;
            return trace;
        }
    }
    return trace;
}

struct Totals {
    int rejected{}, checks{}, overflow{}, peak{};
};

static void inspect(int actor,int shift,Totals& totals) {
    auto [start,end]=reference::sample(actor,shift);
    Events packet{};
    if (!engine::contacts(start,end,packet)) {
        ++totals.rejected;
        return;
    }
    for (int extra=1;extra<=3;++extra) {
        auto rules=prepare(actor,extra);
        ++totals.checks;
        const auto trace=find_end(rules,end,packet);
        totals.peak=std::max(totals.peak,trace.packet.count);
        assert(trace.decisive && trace.packet.count==trace.decisive+extra);
        assert(trace.packet.items[trace.decisive].side==1-actor);
        assert(engine::valid_events(trace.packet,end.tick));
        auto state=end;
        auto events=packet;
        const auto decision=match::consumeContacts(rules,state,events,nullptr,
            match::Flight::Unknown,match::View::FollowA);
        if (decision.ok()) {
            assert(decision.last.rallyEnded());
            assert(state.phase==trace.state.phase && state.server==trace.state.server);
            for (int player=0; player<2; ++player) {
                assert(state.score[player]==trace.state.score[player]);
                assert(state.games[player]==trace.state.games[player]);
            }
            for (int i=0; i<extra; ++i) {
                const auto& a=events.items[packet.count+i];
                const auto& b=trace.packet.items[trace.decisive+i];
                assert(a.tick==b.tick && a.side==b.side && a.kind==b.kind);
            }
            assert(events.count==packet.count+extra);
            assert(events.items[packet.count].kind==Kind::point);
            assert(events.items[packet.count].side==1-actor);
            if (extra>1) assert(events.items[packet.count+1].kind==Kind::game);
            if (extra>2) assert(events.items[packet.count+2].kind==Kind::match);
        } else {
            ++totals.overflow;
            assert(decision.status==match::Status::Overflow);
            assert(events.count==packet.count && rules.live());
        }
        std::printf("%d,%d,%d,%d,%d,%d,%d\n",actor,shift*100,packet.count,extra,
                    int(decision.ok()),trace.decisive,trace.packet.count);
    }
}

int main(int argc,char** argv) {
    if (argc>2 || (argc==2 && std::strcmp(argv[1],"--require-complete"))) return 2;
    Totals totals;
    std::puts("side,offset_um,physical,awards,accepted,decisive,prefix_count");
    for (int actor=0;actor<2;++actor)
        for (int shift=-20;shift<=20;++shift)
            inspect(actor,shift,totals);
    assert(totals.checks+3*totals.rejected==246);
    std::fprintf(stderr,"Rejected physics: %d/82. Overflows: %d/%d. Peak prefix: %d slots.\n",
        totals.rejected,totals.overflow,totals.checks,totals.peak);
    return argc==2 && (totals.rejected || totals.overflow) ? 1 : 0;
}
