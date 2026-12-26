#pragma once
#include "paddle/paddle.hpp"
#include <cmath>
#include <algorithm>

namespace tt::paddle {

// Per integration interval. The engine owns surface geometry and event
// ordering. Feed this object only the last *accepted* surface contact,
// never a speculative sweep. The centre is the supported sphere centre.
class Support {
    Vec3 centre_{}, normal_{};
    Vec3 pinnedCentre_{};
    int pinned_ = -1, previous_ = -1;
    double previousGap_ = 0;
    double envelope_=0;
    int shrinking_ = 0;
    double firstGap_ = 0;
    int reductions_ = 0;
    double previousClosing_ = 0;
    int slowing_ = 0;
    double halfWidth_=0, halfLength_=0;
    double rimWidth_=0, rimLength_=0;
    bool followRim(Vec3 p) {
        if (!(rimWidth_>0 && rimLength_>0)) return true;
        constexpr double radius=.020;
        const Vec3 q{std::clamp(p.x,-rimWidth_,rimWidth_),
                     centre_.y-radius*normal_.y,std::clamp(p.z,-rimLength_,rimLength_)};
        const Vec3 d{p.x-q.x,p.y-q.y,p.z-q.z};
        const double length=std::sqrt(dot(d,d));
        if (!(length>0 && d.y>0 && dot(d,normal_)>.99*length)) return false;
        normal_={d.x/length,d.y/length,d.z/length};
        centre_={q.x+radius*normal_.x,q.y+radius*normal_.y,q.z+radius*normal_.z};
        return true;
    }
    static double dot(Vec3 a, Vec3 b) {
        return a.x*b.x+a.y*b.y+a.z*b.z;
    }
    // Numerical contact envelope, not a measured deformation.
    static constexpr double tolerance = 1e-6;
    static constexpr double collapse = 5e-5;
    // Numerical tolerances in metres. The larger envelopes require
    // repeated loss of clearance or normal speed at the same support.
    static constexpr double persistent = 2.5e-4;
    static constexpr double extended = 3.5e-4;
    bool opposed(const Contact& hit, double limit) const {
        if (!hit.hit || dot(normal_,hit.normal)>=0) return false;
        // A previous support plane extends beyond the net tape. Only
        // sustain pressure if the ball still covers its witness point.
        constexpr double r = .020;
        const auto p = hit.outgoing.position;
        // While rolling across a finite tabletop the supported point
        // follows the centre. Outside it, keep the original witness test.
        if (halfWidth_>0 && std::abs(p.x)<=halfWidth_ && std::abs(p.z)<=halfLength_) {
            // A blade starting in overlap can itself displace a supported
            // centre below the top. Bound any additional correction by
            // the downward component of that specific displacement.
            const double depth=centre_.y-p.y;
            const double displaced=hit.time==0 ? -hit.separation*hit.normal.y : 0;
            return depth>=-limit && depth<=limit+displaced && depth<r;
        }
        const Vec3 d{p.x-centre_.x+r*normal_.x,
                     p.y-centre_.y+r*normal_.y,
                     p.z-centre_.z+r*normal_.z};
        if (rimWidth_>0) {
            const double depth=r-dot(d,normal_);
            const double displaced=hit.time==0 ? -hit.separation*dot(hit.normal,normal_) : 0;
            if (depth>=r || depth>limit+displaced) return false;
        }
        return dot(d,d)<=(r+limit)*(r+limit);
    }
public:
    // Reject invalid data and normalize so a support reaction can only
    // remove kinetic energy, even if the caller supplies a scaled normal.
    bool observe(Vec3 centre, Vec3 normal) {
        const double length = std::sqrt(dot(normal,normal));
        if (!(length>1e-12 && std::isfinite(length) &&
              std::isfinite(dot(centre,centre)))) {
            *this={};
            return false;
        }
        normal={normal.x/length,normal.y/length,normal.z/length};
        if (dot(normal_,normal)<.99) *this={};
        halfWidth_=halfLength_=rimWidth_=rimLength_=0;
        centre_=centre;
        normal_=normal;
        pinned_=-1;
        return true;
    }
    // The engine provides the finite horizontal extent and the last
    // committed centre and outward normal. An edge normal must point
    // from the closest point on the rectangle to that centre.
    bool observeTable(Vec3 centre, Vec3 normal, double halfWidth, double halfLength) {
        if (!observe(centre,normal)) return false;
        const auto matches=[](double x,double n,double half) {
            if (!(half>0 && std::isfinite(half))) return false;
            const double offset=x-std::clamp(x,-half,half);
            return std::abs(offset-.020*n)<=tolerance;
        };
        if (!(normal_.y>0 && matches(centre.x,normal_.x,halfWidth) &&
                             matches(centre.z,normal_.z,halfLength))) {
            *this={};
            return false;
        }
        if (normal_.x==0 && normal_.z==0) {
            halfWidth_=halfWidth;
            halfLength_=halfLength;
        } else {
            rimWidth_=halfWidth;
            rimLength_=halfLength;
        }
        return true;
    }
    bool sustained(int player, const Contact& hit) const {
        if (player<0 || pinned_!=player || !(dot(hit.outgoing.velocity,normal_)<0) ||
            !opposed(hit,envelope_)) return false;
        if (hit.time==0) return true;
        // On a curved rim the same root can recur just after zero.
        // Require both a sub-nanosecond time and a coincident centre.
        if (!(rimWidth_>0 && hit.time>0 && hit.time<=1e-10)) return false;
        const Vec3 d{hit.outgoing.position.x-pinnedCentre_.x,
                     hit.outgoing.position.y-pinnedCentre_.y,
                     hit.outgoing.position.z-pinnedCentre_.z};
        return dot(d,d)<=1e-18;
    }
    // After applying a blade impulse, cancel only the component pressing
    // into an opposing support. Avoid repeatedly applying restitution to
    // the trapped ball when there is no space for a free-flight segment.
    bool settle(int player, const Contact& hit, BallState& ball) {
        // A newly accepted hit terminates the previous constraint, even
        // if this contact is too far from the support to form another.
        pinned_=-1;
        if (!followRim(ball.position)) {
            *this={};
            return false;
        }
        const double vn = dot(normal_,ball.velocity);
        const double gap = dot(normal_,ball.position)-dot(normal_,centre_);
        if (player<0 || player>1 || !hit.hit || !(dot(normal_,hit.normal)<0 && vn<0)) {
            *this={};
            return false;
        }
        // Alternating impacts can converge to sustained contact. Require
        // two reductions greater than one quarter for the same actor and
        // support normal, three to use the extended envelope.
        if (player!=previous_ || gap>=previousGap_*.75) shrinking_=0;
        else if (shrinking_<3) ++shrinking_;
        // On shallow approaches the gap can shrink unevenly. Require
        // an uninterrupted sequence and measure the net contraction.
        if (player!=previous_ || gap>=previousGap_) {
            firstGap_=gap;
            reductions_=0;
        } else if (reductions_<3) ++reductions_;
        // A return can approach its neighbour's height while its normal
        // kinetic energy continues falling. Count only repeated losses.
        if (player!=previous_ || -vn>=previousClosing_*.90) slowing_=0;
        else if (slowing_<4) ++slowing_;
        previousClosing_=-vn;
        previous_=player;
        previousGap_=gap;
        const bool narrowing=halfWidth_>0 &&
            ((reductions_>=3 && gap<firstGap_*.75) || slowing_>=4);
        // Keep the larger tolerance for slowly closing returns with
        // at least four losses. Faster hits still resolve separately.
        const bool slow=halfWidth_>0 && slowing_>=4 && -vn<1.8;
        // The rim is curved. A point moving back over the top
        // can enter contact twice more if its gap is corrected late.
        // Use the same extended envelope after three strongly converging edge hits.
        const bool rolling=rimWidth_>0 && shrinking_>=2 && gap<firstGap_*.4;
        const double limit=(slow || rolling) ? extended : (shrinking_>=3 || narrowing) ? persistent :
                           shrinking_>=2 ? collapse : tolerance;
        if (!opposed(hit,limit)) return false;
        // Projecting an overlap upward costs potential energy. A support
        // may remove the normal kinetic energy, but cannot supply work.
        // Leave infeasible corrections to the ordinary surface solver.
        constexpr double gravity=9.80665;
        if (!(.5*vn*vn >= -gravity*normal_.y*gap)) return false;
        pinned_=player;
        envelope_=opposed(hit,tolerance) ? tolerance : opposed(hit,collapse) ? collapse : limit;
        const auto project = [this](Vec3 v, double d) {
            return Vec3{v.x-normal_.x*d,v.y-normal_.y*d,v.z-normal_.z*d};
        };
        ball.position=project(ball.position,gap);
        pinnedCentre_=ball.position;
        ball.velocity=project(ball.velocity,vn);
        return true;
    }
};

} // namespace tt::paddle
