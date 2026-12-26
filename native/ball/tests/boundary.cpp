// Offline probe. Intersect the descending, uninterrupted arc with an
// infinite horizontal surface before checking the finite playing area.
// A negative margin alone cannot rule out subsequent rim contact.
#include "ball/calibration/angles.hpp"
#include <cassert>
#include <cstdio>

using namespace tt::ball;

struct Crossing {
    double time{};
    State arc{};
    double side{}, end{};
};

Crossing crossing(State b, const Air& air) {
    constexpr double dt = fixedStep/8;
    constexpr double y = tableY+radius;
    for (int i=0; i<16*tt::Hz; ++i) {
        auto next = flight(b,dt,air);
        if (b.position.y>=y && next.position.y<=y && next.velocity.y<0) {
            double lo = 0, hi = dt;
            for (int j=0; j<36; ++j) {
                const double t = (lo+hi)*.5;
                if (flight(b,t,air).position.y>y) lo = t;
                else hi = t;
            }
            const auto arc = flight(b,hi,air);
            return {i*dt+hi,arc,halfWidth-std::abs(arc.position.x),halfLength-std::abs(arc.position.z)};
        }
        if (next.position.y<tableY && next.velocity.y<0) break;
        b = next;
    }
    return {};
}

// Independent geometry for overhangs. Search the upper rim only,
// from the first possible contact plane to the playing-surface height.
struct Rim {
    double gap{}; // minimum free-flight separation minus radius
    double seconds{}; // first inward contact, zero for no hit
    Vector centre{};
};

Vector offset(const State& b) {
    const auto p = b.position;
    return {p.x-std::clamp(p.x,-halfWidth,halfWidth),p.y-tableY,
            p.z-std::clamp(p.z,-halfLength,halfLength)};
}

Rim rim(const Crossing& c, const Air& air) {
    if (c.time<=0 || (c.side>=0 && c.end>=0)) return {};
    auto b = c.arc;
    double closest = norm(offset(b))-radius;
    double contact = 0;
    Vector point{};
    constexpr double dt = fixedStep/8;
    for (int i=0; i<tt::Hz; ++i) {
        auto state = [&](double t) { return flight(b,t,air); };
        auto bisect = [&](double hi, auto before) {
            double lo = 0;
            for (int j=0; j<38; ++j) {
                const double mid = (lo+hi)*.5;
                if (before(state(mid))) lo = mid;
                else hi = mid;
            }
            return hi;
        };
        auto falling = [](const State& s) { return dot(offset(s),s.velocity)<0; };
        const bool last = state(dt).position.y<=tableY;
        const double h = last ? bisect(dt,[](const State& s){return s.position.y>tableY;}) : dt;
        const double t = !falling(b) ? 0 : falling(state(h)) ? h : bisect(h,falling);
        const double gap = norm(offset(state(t)))-radius;
        closest = std::min(closest,gap);
        if (!contact && gap<0) {
            const double hit = bisect(t,[](const State& s){return norm(offset(s))>radius;});
            point = state(hit).position;
            contact = c.time+i*dt+hit;
        }
        if (last) return {closest,contact,point};
        b = state(dt);
    }
    return {}; // unresolved shallow dip
}

// Match the game's fractional first step. An earlier net or own
// contact invalidates the free-flight extrapolation to the target.
struct Observed {
    int kind{}; // 0 no target, 1 target, 2 other surface
    double time{};
    Vector centre{}, normal{};
};

Observed observe(State b, double lag, const Model& model) {
    double elapsed = 0;
    const double initial = b.position.z;
    for (int i=0; i<=2*tt::Hz; ++i) {
        const double dt = !i && lag>0 ? lag : fixedStep;
        const auto result = advance(b,model,dt);
        assert(!result.exhausted && detail::valid(b));
        if (result.count) {
            const auto& c = result.contacts[0];
            if (c.kind!=Impact::Table || c.centre.z*initial>=0) return {2};
            return {1,elapsed+c.seconds,c.centre,c.normal};
        }
        elapsed += dt;
        if (b.position.y<tableY && b.velocity.y<0) break;
    }
    return {};
}

struct Difference {
    double time{}, position{}, normal{};
};

Difference compare(const Crossing& c, const Rim& r, const Observed& o) {
    if (o.kind==2 || !(c.time>0 && c.arc.position.z>0)) return {};
    const bool interior = c.side>=0 && c.end>=0;
    assert((o.kind==1)==(interior || r.seconds>0));
    if (!o.kind) return {};
    const auto point = interior ? c.arc.position : r.centre;
    const auto time = interior ? c.time : r.seconds;
    const auto d = offset({point,{},{}});
    return {std::abs(o.time-time),norm(o.centre-point),norm(o.normal-d*(1/norm(d)))};
}

// Resolve near-line sensitivity separately for every air model.
// The perturbations are design probes, not camera precision estimates.
State perturb(State b, int height, int pitch) {
    const double angle = pitch*3.141592653589793/1800;
    const double c = std::cos(angle), s = std::sin(angle);
    const auto v = b.velocity;
    b.position.y += .001*height;
    b.velocity = {v.x,v.y*c+v.z*s,v.z*c-v.y*s};
    return b;
}

struct Stability {
    int targets = -1; // outside the selected band
    int flipHeight{}, flipPitch{};
};

Stability sensitivity(const State& b, double lag, const Model& m,
                      const Crossing& c, const Observed& nominal) {
    if (!(c.time>0 && c.arc.position.z>0 && std::abs(std::min(c.end,c.side))<=radius))
        return {};
    Stability result{0};
    for (int h=-1; h<=1; ++h) for (int p=-1; p<=1; ++p) {
        const auto test = h || p ? observe(perturb(b,h,p),lag,m) : nominal;
        result.targets += test.kind==1;
        if ((test.kind==1)!=(nominal.kind==1)) {
            result.flipHeight += p==0;
            result.flipPitch += h==0;
        }
    }
    return result;
}

void analytic() {
    Air vacuum{};
    vacuum.density = 0;
    for (double over : {.001,.012,.019999,.020001}) {
        State b{{halfWidth+over,.81,.5},{0,-2,0},{}};
        const auto c = crossing(b,vacuum);
        const auto r = rim(c,vacuum);
        assert(std::abs(r.gap-(over-radius))<1e-11);
        assert((r.seconds>0)==(over<radius));
        if (r.seconds>0) {
            const double y = tableY+std::sqrt(radius*radius-over*over);
            assert(std::abs(r.centre.y-y)<1e-11);
        }
    }
    for (double sign : {-1.,1.}) for (double vx : {0.,2.,5.})
        for (double vz : {3.,6.,12.}) for (double vy : {-1.,0.,2.}) {
            const State b{{0,1.,-sign},{vx,vy,sign*vz},{}};
            const auto changed = perturb(b,1,-1);
            assert(std::abs(norm(changed.velocity)-norm(b.velocity))<1e-12);
            assert(changed.velocity.x==vx && std::abs(changed.position.y-1.001)<1e-12);
            const auto c = crossing(b,vacuum);
            const auto t = (vy+std::sqrt(vy*vy+2*gravity*(1-tableY-radius)))/gravity;
            assert(std::abs(t-c.time)<1e-11);
            assert(std::abs(c.side-(halfWidth-vx*t))<1e-10);
            assert(std::abs(c.end-(halfLength-std::abs(-1+vz*t)))<1e-10);
        }
}

int main(int argc, char**) {
    analytic();
    if (argc>1) return 0;
    State b{};
    double lag{};
    int n;
    while ((n=std::scanf("%lf%lf%lf%lf%lf%lf%lf%lf%lf%lf",
                         &lag,&b.position.x,&b.position.y,&b.position.z,
                         &b.velocity.x,&b.velocity.y,&b.velocity.z,
                         &b.spin.x,&b.spin.y,&b.spin.z))!=EOF) {
        if (n!=10 || !(lag>=0 && lag<=fixedStep) || !detail::valid(b)) return 2;
        for (const auto& m : calibration::variations()) {
            const auto c = crossing(b,m.air);
            const auto r = rim(c,m.air);
            const auto event = observe(b,lag,m);
            const auto diff = compare(c,r,event);
            const auto stable = sensitivity(b,lag,m,c,event);
            std::printf("%.15g %.15g %.15g %.15g %.15g %.15g %.15g %.15g %.15g %.15g "
                        "%d %.15g %.15g %.15g %d %d %d\n",
                        c.time,c.side,c.end,c.arc.position.x,c.arc.position.z,
                        r.gap,r.seconds,r.centre.x,r.centre.y,r.centre.z,
                        event.kind,diff.time,diff.position,diff.normal,
                        stable.targets,stable.flipHeight,stable.flipPitch);
        }
    }
}
