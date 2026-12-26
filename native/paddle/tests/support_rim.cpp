#include "paddle/support.hpp"
#include "ball/solver.hpp"
#include <cstdio>

int main() {
    using namespace tt;
    using namespace tt::ball;
    int invalid=0, missing=0, excess=0, lost=0, reversed=0;
    double error=0;
    for (int axis : {0,1}) for (int sign : {-1,1}) for (int j=1;j<=128;++j) {
        const double angle=.1+j*.007;
        const Vec3 edge{axis ? 0 : sign*halfWidth,tableY,axis ? sign*halfLength : 0};
        const auto normal=[=](double a) {
            return Vec3{axis ? 0 : sign*std::sin(a),std::cos(a),axis ? sign*std::sin(a) : 0};
        };
        const auto n=normal(angle), next=normal(angle+.05);
        const Vec3 tangent{axis ? 1. : 0.,0.,axis ? 0. : 1.};
        // A copied edge normal is not evidence of a curved support
        // underneath a point elsewhere on the playing surface.
        paddle::Support stale;
        invalid+=stale.observeTable({0,tableY+radius,0},n,halfWidth,halfLength);
        for (int kind=0;kind<3;++kind) {
            paddle::Support s;
            s.observeTable(edge+n*radius,n,halfWidth,halfLength);
            const auto depth=kind==0 ? 0 : kind==1 ? .003 : .025;
            BallState b{edge+next*(radius-depth), tangent-next*2, {11,25,37}};
            paddle::Contact h;
            h.hit=true;
            h.normal=next*(-1);
            h.outgoing=b;
            const auto pinned=s.settle(0,h,b);
            if (kind==1) { excess+=pinned; continue; }
            if (kind==2) { reversed+=pinned; continue; }
            missing+=!pinned;
            lost+=norm(b.spin-h.outgoing.spin)>1e-12;
            error=std::max(error,norm(b.velocity-tangent));
            error=std::max(error,norm(b.position-h.outgoing.position));
        }
    }
    std::printf("rounded support: %d missing, %d deep, %d reversed, %d spin changes, "
                "max residual %.3g\n",missing,excess,reversed,lost,error);
    std::printf("inconsistent rim inputs accepted %d\n",invalid);
    return invalid || missing || excess || reversed || lost || error>1e-11;
}
