// Replay a measured simulation tick at the contact API, independently of
// AI policy. Only the zero-offset near-side case is the captured state.
#include "edge.hpp"
#include <cstdio>
#include <cstring>

using namespace tt;

static bool replay(int actor, int offset) {
    auto [start,end]=reference::sample(actor,offset);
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
