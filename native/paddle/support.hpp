#pragma once
#include "paddle/paddle.hpp"

namespace tt::paddle {

// Per integration interval. The engine owns surface geometry and event
// ordering. Feed this object only the last *accepted* surface contact,
// never a speculative sweep. The centre is the supported sphere centre.
class Support {
    Vec3 centre_{}, normal_{};
    int pinned_ = -1, previous_ = -1;
    double previousGap_ = 0;
    double envelope_=0;
    int shrinking_ = 0;
    static double dot(Vec3 a, Vec3 b) {
        return a.x*b.x+a.y*b.y+a.z*b.z;
    }
    // Numerical contact envelope, not a measured deformation.
    static constexpr double tolerance = 1e-6;
    static constexpr double collapse = 5e-5;
    bool opposed(const Contact& hit, double limit) const {
        if (!hit.hit || dot(normal_,hit.normal)>=0) return false;
        // A previous support plane extends beyond the net tape. Only
        // sustain pressure if the ball still covers its witness point.
        constexpr double r = .020;
        const auto p = hit.outgoing.position;
        const Vec3 d{p.x-centre_.x+r*normal_.x,
                     p.y-centre_.y+r*normal_.y,
                     p.z-centre_.z+r*normal_.z};
        return dot(d,d)<=(r+limit)*(r+limit);
    }
public:
    void observe(Vec3 centre, Vec3 normal) {
        if (dot(normal_,normal)<.99) *this={};
        centre_=centre;
        normal_=normal;
        pinned_=-1;
    }
    bool sustained(int player, const Contact& hit) const {
        return pinned_==player && dot(hit.outgoing.velocity,normal_)<0 &&
               opposed(hit,envelope_);
    }
    // After applying a blade impulse, cancel only the component pressing
    // into an opposing support. Avoid repeatedly applying restitution to
    // the trapped ball when there is no space for a free-flight segment.
    bool settle(int player, const Contact& hit, BallState& ball) {
        const double vn = dot(normal_,ball.velocity);
        const double gap = dot(normal_,ball.position)-dot(normal_,centre_);
        if (!hit.hit || dot(normal_,hit.normal)>=0 || vn>=0) {
            *this={};
            return false;
        }
        // Alternating impacts can converge to sustained contact. Require
        // two successive halvings for the same actor and support normal.
        shrinking_ = player==previous_ && gap<previousGap_*.5 ? shrinking_+1 : 0;
        previous_=player;
        previousGap_=gap;
        if (!opposed(hit,shrinking_>=2 ? collapse : tolerance)) return false;
        pinned_=player;
        envelope_=opposed(hit,tolerance) ? tolerance : collapse;
        const auto project = [this](Vec3 v, double d) {
            return Vec3{v.x-normal_.x*d,v.y-normal_.y*d,v.z-normal_.z*d};
        };
        ball.position=project(ball.position,gap);
        ball.velocity=project(ball.velocity,vn);
        return true;
    }
};

} // namespace tt::paddle
