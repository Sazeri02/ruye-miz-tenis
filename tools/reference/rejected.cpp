// Diagnostic-only observer. Use the GNU linker --wrap option for the two
// engine symbols named below. All impulses and decisions use production code.
#include "engine/engine.hpp"
#include <cstdio>

#define CONTACT "_ZN2tt6engine8contactsERKNS_8SnapshotERS1_RNS_6EventsEPNS0_14PaddleApproachE"
#define RALLY "_ZN2tt6engine5rallyERKNS_8SnapshotERS1_RNS0_10ComponentsERNS_6EventsE"

namespace tt::engine {
extern decltype(contacts) run_contacts asm("__real_" CONTACT);
extern decltype(contacts) watch_contacts asm("__wrap_" CONTACT);
extern decltype(rally) run_rally asm("__real_" RALLY);
extern decltype(rally) watch_rally asm("__wrap_" RALLY);

static void pose(const PlayerState& actor) {
    const auto p=actor.paddle;
    const auto q=actor.rotation;
    std::fprintf(stderr," %.17g %.17g %.17g %.17g %.17g %.17g %.17g\n",
        p.x,p.y,p.z,q.x,q.y,q.z,q.w);
}

bool watch_contacts(const Snapshot& before, Snapshot& after,
                    Events& out, PaddleApproach* incoming) noexcept {
    const bool ok=run_contacts(before,after,out,incoming);
    if (!ok) {
        std::fprintf(stderr,"contacts rejected tick %u with %d events\n",after.tick,out.count);
        for (int side=0; side<2; ++side) {
            std::fprintf(stderr,"Side %d from and to\n",side);
            pose(before.players[side]);
            pose(after.players[side]);
        }
        for (int i=0; i<out.count; ++i) {
            const auto& e=out.items[i];
            std::fprintf(stderr,"slot %d kind %d side %d xyz %.10g %.10g %.10g speed %.10g\n",
                i,int(e.kind),e.side,e.position.x,e.position.y,e.position.z,e.speed);
        }
    }
    return ok;
}

bool watch_rally(const Snapshot& before, Snapshot& after,
                 Components& world, Events& out) noexcept {
    const bool ok=run_rally(before,after,world,out);
    if (!ok) {
        std::fprintf(stderr,"rally rejected tick %u with %d events\n",after.tick,out.count);
        // Inspect a copy only. These records are uncommitted and cannot
        // advance the match. A failed physics call has no valid final pose.
        auto rules=world.rules;
        auto snapshot=before;
        snapshot.tick=after.tick;
        if (rules.phase()!=match::Phase::Playable || out.count<2 ||
            out.items[0].kind!=Kind::paddle ||
            out.items[0].side!=static_cast<int>(rules.nextHitter())) return ok;
        std::fprintf(stderr,"Prior score %d-%d games %d-%d, next hitter %d\n",
            before.score[0],before.score[1],before.games[0],before.games[1],
            int(rules.nextHitter()));
        for (int i=0; i<out.count; ++i) {
            Events step{};
            step.items[step.count++]=out.items[i];
            const auto result=match::consumeContacts(rules,snapshot,step,nullptr,
                match::Flight::Unknown,match::View::FollowA);
            if (!result.ok()) break;
            if (result.last.rallyEnded()) {
                std::fprintf(stderr,"Diagnostic only: event %d implies player %d, "
                    "score %d-%d games %d-%d\n",i+1,int(result.last.winner),
                    snapshot.score[0],snapshot.score[1],snapshot.games[0],snapshot.games[1]);
                break;
            }
        }
    }
    return ok;
}
} // namespace tt::engine
