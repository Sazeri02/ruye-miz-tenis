#pragma once
#include "engine/engine.hpp"

namespace tt::reference {
inline Vec3 turn(Vec3 p) { return {-p.x,p.y,-p.z}; }
inline void rotate_court(Snapshot& frame) {
    frame.ball = {turn(frame.ball.position), turn(frame.ball.velocity), turn(frame.ball.spin)};
    auto p=frame.players[0];
    const auto q=p.rotation;
    p.rotation={q.z,q.w,-q.x,-q.y};
    p.paddle=turn(p.paddle);
    p.position=turn(p.position);
    frame.players[1]=p;
    frame.players[0]={{0,0,2},{0,1,1.6},{0,1,0,0}};
}

struct Interval { Snapshot start, end; };

inline Interval sample(int actor, int offset) {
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
    return {start,end};
}
} // namespace tt::reference
