// Replay a measured simulation tick at the contact API, independently of
// AI policy. Only the zero-offset near-side case is the captured state.
#include "engine/engine.hpp"
#include <cstdio>
#include <cstring>

using namespace tt;

static Vec3 turn(Vec3 p) { return {-p.x,p.y,-p.z}; }
static void rotate_court(Snapshot& frame) {
    frame.ball = {turn(frame.ball.position), turn(frame.ball.velocity), turn(frame.ball.spin)};
    auto p=frame.players[0];
    const auto q=p.rotation;
    p.rotation={q.z,q.w,-q.x,-q.y};
    p.paddle=turn(p.paddle);
    p.position=turn(p.position);
    frame.players[1]=p;
    frame.players[0]={{0,0,2},{0,1,1.6},{0,1,0,0}};
}

static bool replay(int actor, int offset) {
    Snapshot start{};
    start.phase=Phase::rally;
    start.tick=47612;
    start.server=1;
    start.ball={{.73389644221131312,.78419931444380486,1.3784289197359652},
                {1.1617177148005549,1.6103631780658494,4.5164263115164367},
                {-28.15839595257496,39.619452291094142,-42.075007061404335}};
    const double dy=offset*.0001;
    start.players[0]={{.08693249177162886,0,1.9442438124684958},
        {.73389644221131312,.876+dy,1.4044289197359652},
        {.66470819083984078,.73805783140065828,-.04577385037940164,-.10648198514315621}};
    // The other paddle is more than two metres from the contact.
    start.players[1]={{0,0,-2},{0,1,-1.6},{0,0,0,1}};
    auto end=start;
    ++end.tick;
    end.players[0].paddle={.73389644221131312,.87162385042508439+dy,1.393660723761635};
    end.players[0].rotation={.68053266617990704,.72342832850149552,-.047507361059311366,-.10615928800052993};
    if (actor) {
        rotate_court(start);
        rotate_court(end);
    }
    Events events{};
    const bool complete=engine::contacts(start,end,events);
    const bool valid=engine::valid(end) && engine::valid_events(events,end.tick);
    int alternating=0;
    for (int i=0; i<events.count; ++i) {
        const auto& e=events.items[i];
        if (e.kind!=(i%2 ? Kind::table : Kind::paddle) || e.side!=actor) break;
        ++alternating;
    }
    std::printf("%d,%d,%d,%d,%d,%d\n",actor,offset*100,int(complete),int(valid),events.count,alternating);
    return complete && valid;
}

int main(int argc,char** argv) {
    if (argc>2 || (argc==2 && std::strcmp(argv[1],"--require-complete"))) return 2;
    std::puts("side,offset_um,complete,valid,event_count,alternating_prefix");
    bool all=true;
    for (int actor=0; actor<2; ++actor)
        for (int shift=-20; shift<=20; ++shift)
            if (!replay(actor,shift)) all=false;
    return argc==2 && !all ? 1 : 0;
}
