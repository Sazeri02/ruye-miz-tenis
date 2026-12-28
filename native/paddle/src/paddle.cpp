#include "paddle/paddle.hpp"
#include "rotation_math.hpp"
#include <algorithm>
#include <cmath>

namespace tt::paddle {
namespace {
using Vec = Vec3;
Vec operator+(Vec a, Vec b) { return {a.x+b.x,a.y+b.y,a.z+b.z}; }
Vec operator-(Vec a, Vec b) { return {a.x-b.x,a.y-b.y,a.z-b.z}; }
Vec operator*(Vec a, double s) { return {a.x*s,a.y*s,a.z*s}; }
inline double dot(Vec a, Vec b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
inline Vec cross(Vec a, Vec b) {
    return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};
}
inline double norm(Vec a) { return std::sqrt(dot(a,a)); }

bool finite(Vec a) {
    return std::isfinite(a.x) && std::isfinite(a.y) && std::isfinite(a.z);
}
bool finite(const Rubber& r) {
    return std::isfinite(r.restitution) && std::isfinite(r.friction) &&
           std::isfinite(r.grip) && std::isfinite(r.tangentialReturn) &&
           std::isfinite(r.lossSpeed) && r.lossSpeed>=0 &&
           std::isfinite(r.compressionOnset) && r.compressionOnset>=0;
}
bool finite(const BallState& b) {
    return finite(b.position) && finite(b.velocity) && finite(b.spin);
}

constexpr double radius = 0.020;
constexpr double mass = 0.0027;
// The broad phase must admit every endpoint accepted by the narrow phase.
constexpr double gapTolerance = 1e-12; // m
constexpr double penetrationTolerance = 1e-13; // m at interior splits
constexpr double closingTolerance = 1e-8; // m/s
constexpr double timeResolution = 2e-11; // s

struct Blade : Equipment {
    Vec center, velocity, omega, normal, up;
};
inline Vec rotate(Vec v, Vec omega, double t) {
    const double w = norm(omega);
    if (w == 0 || t == 0) return v;
    const Vec axis = omega*(1/w);
    const auto [s,c] = detail::sinCos(w*t);
    return v*c + cross(axis,v)*s + axis*(dot(axis,v)*(1-c));
}

struct Basis {
    Vec x,y,z;
    Vec local(Vec v) const { return {dot(v,x),dot(v,y),dot(v,z)}; }
    Vec world(Vec v) const { return x*v.x+y*v.y+z*v.z; }
};

// Closest point on an extruded ellipse. Radial scaling biases rim normals.
// For outside points the Lagrange multiplier is nonnegative and unique.
inline Vec closest(Vec q, const Blade& b) {
    const double a = b.halfWidth, h = b.halfHeight;
    const double x = q.x/a, y = q.y/h;
    q.z = std::clamp(q.z,-b.halfDepth,b.halfDepth);
    if (x*x + y*y <= 1) return q;
    const double u = a*a, v = h*h;
    const double scale = detail::norm2(a*q.x,h*q.y);
    // Bounding both denominators by their common min/max yields a much
    // tighter initial bracket than [0, scale]. Newton steps from below
    // converge monotonically for this convex, decreasing constraint.
    double lo = std::max(0.0,scale-std::max(u,v));
    double hi = scale-std::min(u,v);
    double l = lo;
    for (int i=0; i<48; ++i) {
        const double px = a*q.x/(l+u), py = h*q.y/(l+v);
        const double residual = px*px+py*py-1;
        if (std::abs(residual)<=2e-15) {
            hi = l;
            break;
        }
        if (residual>0) lo = l;
        else hi = l;
        const double slope = 2*(px*px/(l+u)+py*py/(l+v));
        const double trial = l+residual/slope;
        l = trial>lo && trial<hi ? trial : (lo+hi)*.5;
    }
    return {q.x*u/(hi+u),q.y*v/(hi+v),q.z};
}

// Twelve-sided grip profile of the match mesh, in blade coordinates.
constexpr double unit = 0.86602540378443864676;
constexpr Vec profile[] = {
    {0,0,.73},{.5,0,.73*unit},{unit,0,.365},{1,0,0},
    {unit,0,-.365},{.5,0,-.73*unit},{0,0,-.73},{-.5,0,-.73*unit},
    {-unit,0,-.365},{-1,0,0},{-unit,0,.365},{-.5,0,.73*unit}
};
Vec segment(Vec p, Vec a, Vec b) {
    const Vec v = b-a;
    return a+v*std::clamp(dot(p-a,v)/dot(v,v),0.0,1.0);
}
struct GripShape {
    double low, high, bottom, top;
};
constexpr GripShape grip{-.186,-.066,.018,.013};
constexpr GripShape band{-.184,-.178,.0181,.0181};

Vec closestHandle(Vec q, const GripShape& geometry) {
    const auto [low,high,bottom,top] = geometry;
    const double slope = (top-bottom)/(high-low);
    const double y = std::clamp(q.y,low,high);
    const double radiusAtY = bottom+slope*(y-low);
    Vec best{0,y,0};
    bool outside = false;
    const auto consider = [&](Vec test) {
        if (dot(test-q,test-q)<dot(best-q,best-q)) best = test;
    };
    // Each side is a flat trapezoid. Project to its plane and test the
    // span between both tapered generators. Edge segments cover corners.
    for (int i=0; i<12; ++i) {
        const Vec a = profile[i], b = profile[(i+1)%12], v = b-a;
        const double k = -v.z*a.x+v.x*a.z;
        const Vec n{-v.z,-slope*k,v.x};
        if (v.x*q.z-v.z*q.x>radiusAtY*k) outside = true;
        const Vec p0 = a*bottom+Vec{0,low,0}, p1 = a*top+Vec{0,high,0};
        const double distance = dot(q-p0,n);
        const Vec p = q-n*(distance/dot(n,n));
        if (p.y>=low && p.y<=high) {
            const double r = bottom+slope*(p.y-low);
            const double along = dot(p-a*r,v);
            if (along>=0 && along<=r*dot(v,v)) consider(p);
        }
        consider(segment(q,p0,p1));
        consider(segment(q,p0,p0+v*bottom));
        consider(segment(q,p1,p1+v*top));
    }
    return outside ? best : Vec{q.x,y,q.z};
}

struct Sample {
    double t, gap, rate;
    Vec closestPoint, normal;
    double faceDot{};
};

// A restored centre inside the wood has zero distance to the solid.
// Preserve a closing face when tracing back through the rubber. Otherwise
// the shortest correction can be through the wall of the ellipse.
Vec insideNormal(Vec q, const Blade& blade, Vec velocity, double& depth) {
    const double a = blade.halfWidth, b = blade.halfHeight;
    // When the faces tie within roundoff, oppose the relative motion.
    const bool back = std::abs(q.z)<=1e-14 ? velocity.z>0 : q.z<0;
    const Vec face{0,0,back ? -1.0 : 1.0};
    depth = blade.halfDepth-face.z*q.z;
    // Scaling a unit disk stretches every distance by at least min(a,b).
    if (std::min(a,b)*(1-detail::norm2(q.x/a,q.y/b))>=depth) return face;
    const double closing = -face.z*velocity.z;
    if (closing>closingTolerance) {
        const Vec entry = q-velocity*(depth/closing);
        if (detail::norm2(entry.x/a,entry.y/b)<=1) return face;
    }
    // In the first quadrant the derivative of squared distance to
    // (a cos u, b sin u), divided by 2 sin u cos u, increases monotonically.
    double lo = 0, hi = detail::pi/2;
    for (int i=0; i<52; ++i) {
        const double mid = (lo+hi)*.5;
        const auto [s,c] = detail::sinCos(mid);
        if (a*std::abs(q.x)*s-b*std::abs(q.y)*c < (a*a-b*b)*s*c) lo = mid;
        else hi = mid;
    }
    const auto [s,c] = detail::sinCos((lo+hi)*.5);
    const double wall = detail::norm2(a*c-std::abs(q.x),b*s-std::abs(q.y));
    if (wall>=depth) return face;
    depth = wall;
    const Vec gradient{std::copysign(c/a,q.x),std::copysign(s/b,q.y),0};
    return gradient*(1/norm(gradient));
}

// Correction to the straight tangent trajectory. The acceleration of a
// cubic is affine, so its norm is bounded by the larger endpoint norm.
struct Arc {
    Vec quadratic{}, cubic{}, spinRate{};
    Vec displacement(double t) const { return (quadratic+cubic*t)*(t*t); }
    Vec velocity(double t) const { return (quadratic*2+cubic*(3*t))*t; }
    double acceleration(double dt) const {
        return std::max(norm(quadratic*2),norm(quadratic*2+cubic*(6*dt)));
    }
};

struct Sweep {
    const BallState& ball;
    const Blade& blade;
    Basis axes;
    Vec offset, speed;
    double accelerationBound, duration, rotationFactor;
    Arc arc;
    const GripShape* handle;

    // The rotating support normal moves at |omega x n|, constant on
    // the arc. Bound the projected acceleration at its initial direction
    // plus the maximum change in direction and both rotation terms.
    // A near-parallel axis still receives a tight bound after roundoff.
    double projectedBound(Vec n) const {
        const double initial = 2*dot(n,arc.quadratic);
        const double projected = std::max(std::abs(initial),
            std::abs(initial+6*duration*dot(n,arc.cubic)));
        return std::min(accelerationBound,projected+norm(cross(n,blade.omega))*rotationFactor);
    }

    // The blade contains a circular cylinder that is invariant under
    // in-plane rotation. Bound both its axial and radial gaps to avoid
    // subdividing a sustained rim touch all the way around that circle.
    bool staysOnHead(double distance) const {
        const double height = std::abs(dot(offset,axes.z));
        const double rate = std::abs(dot(speed-cross(blade.omega,offset),axes.z));
        const double travel = duration*(rate+.5*projectedBound(axes.z)*duration);
        const double low = std::max(0.,height-travel);
        const double radial = std::sqrt(std::max(0.,distance*distance-low*low));
        const double edge = std::max(0.,radial-std::min(blade.halfWidth,blade.halfHeight));
        const double face = std::max(0.,height+travel-blade.halfDepth);
        return detail::norm2(edge,face)<=radius+gapTolerance;
    }

    Vec closestPoint(Vec q) const {
        return handle ? closestHandle(q,*handle) : closest(q,blade);
    }

    Sample sample(double t) const {
        const Vec d = offset + speed*t + arc.displacement(t);
        const Vec q = axes.local(rotate(d,blade.omega,-t));
        const Vec p = closestPoint(q);
        const Vec delta = q-p;
        const double length = norm(delta);
        // After a restore a center can be inside a grip. Reconstruct a
        // valid contact by tracing backward along relative motion until
        // the whole sphere clears this convex part. Never run this for
        // recursive interior samples after time zero.
        if (handle && t==0 && length<=1e-14) {
            const Vec velocity = axes.local(speed-cross(blade.omega,d));
            const double magnitude = norm(velocity);
            if (magnitude<=closingTolerance) return {0,-radius,0,q,{}};
            const Vec direction = velocity*(-1/magnitude);
            double lo = 0, hi = handle->high-handle->low+2*(handle->bottom+radius);
            for (int i=0; i<38; ++i) {
                const double mid = (lo+hi)*.5;
                const Vec center = q+direction*mid;
                if (norm(center-closestHandle(center,*handle))<radius) lo = mid;
                else hi = mid;
            }
            const Vec center = q+direction*hi;
            const Vec point = closestHandle(center,*handle);
            const Vec n = axes.world((center-point)*(1/norm(center-point)));
            return {0,-radius,dot(n,speed-cross(blade.omega,axes.world(point))),point,n};
        }
        if (!handle && t==0 && length<=1e-14) {
            const Vec velocity = speed-cross(blade.omega,d);
            double depth;
            const Vec localNormal = insideNormal(q,blade,axes.local(velocity),depth);
            const Vec n = axes.world(localNormal);
            return {0,-radius,dot(n,velocity),q+localNormal*depth,n,localNormal.z};
        }
        // For interior search samples only the negative gap is significant.
        const Vec localNormal = length > 1e-14 ? delta*(1/length)
                                               : Vec{0,0,q.z<0 ? -1.0 : 1.0};
        const Vec n = rotate(axes.world(localNormal),blade.omega,t);
        const Vec point = length > 1e-14 ? p : q+localNormal*(blade.halfDepth-std::abs(q.z));
        // Store the local face projection before any world rotations.
        // A pure face must not inherit even a small amount of rim friction.
        const double faceDot = localNormal.x==0 && localNormal.y==0
            ? (localNormal.z<0 ? -1.0 : 1.0) : localNormal.z;
        return {t,length-radius,dot(n,speed+arc.velocity(t)-cross(blade.omega,d)),
                point,n,faceDot};
    }

    // Interior control point of the cubic Hermite interpolant of the
    // blade-relative centre, expressed in Bernstein form.
    double controlGap(double t, double step) const {
        const Vec d = offset + speed*t + arc.displacement(t);
        const Vec v = speed+arc.velocity(t)-cross(blade.omega,d);
        const Vec q = axes.local(rotate(d+v*step,blade.omega,-t));
        return norm(q-closestPoint(q))-radius;
    }

    // A separating overlap needs a real interval of clearance before a
    // second impact is possible. Distance to a convex solid is convex,
    // so along the chord it is bounded above by the endpoint gaps.
    // Curvature of the blade-relative path adds at most bend*u*(1-u)
    // at fraction u. Search left first to keep the first return.
    bool findClearance(const Sample& a, const Sample& b, double fourth,
                       int depth, double& start) const {
        const double dt = b.t-a.t;
        const double bend = .5*accelerationBound*dt*dt;
        if (b.gap<=gapTolerance) {
            const double high = std::max(a.gap,b.gap);
            if (high+.25*bend<=gapTolerance) return false;
            // The chord bound is loose for sustained tangential motion.
            // A cubic stays in the hull of its four controls. Rotation
            // adds at most max|q''''| dt^4/384 to the Hermite interpolant.
            const double error = fourth*dt*dt*dt*dt/384;
            if (high+error<=gapTolerance && controlGap(a.t,dt/3)+error<=gapTolerance &&
                controlGap(b.t,-dt/3)+error<=gapTolerance) return false;
        }
        // At a crossing after h seconds the slope is at least
        // (gapTolerance-a.gap)/h - A*h/2. If this remains positive
        // throughout the interval, a return before b is impossible.
        if (a.gap+bend<=gapTolerance || depth==0 || dt<timeResolution) {
            if (b.gap<=gapTolerance) return false;
            start = b.t;
            return true;
        }
        const Sample mid = sample(a.t+dt*.5);
        return findClearance(a,mid,fourth,depth-1,start) ||
               findClearance(mid,b,fourth,depth-1,start);
    }

    // In blade coordinates a supporting plane at the midpoint bounds the
    // whole convex blade. Taylor's inequality bounds the moving ball's
    // distance from that plane for the entire interval, including rotation.
    bool search(double start, double end, int depth, Sample& hit) const {
        const double half = (end-start)*0.5;
        const Sample mid = sample(start+half);
        const double error = 0.5*projectedBound(mid.normal)*half*half;
        if (mid.gap >= std::abs(mid.rate)*half + error - penetrationTolerance) {
            // Use endpoint tolerance only at the real step boundary.
            // At interior splits it can turn a near-tangent into an impulse.
            if (end==duration && mid.rate<0 && mid.gap<=-mid.rate*half+error+gapTolerance) {
                const Sample last = sample(end);
                if (std::abs(last.gap)<=gapTolerance && last.rate < -closingTolerance) {
                    hit = last;
                    return true;
                }
            }
            return false;
        }
        if (depth == 0 || end-start < timeResolution) {
            const Sample last = sample(end);
            const double tolerance = end==duration ? gapTolerance : -penetrationTolerance;
            if (last.gap<=tolerance && last.rate < -closingTolerance) {
                hit = last;
                return true;
            }
            return false;
        }
        return search(start,mid.t,depth-1,hit) || search(mid.t,end,depth-1,hit);
    }
};

// Only the part of compression left after arresting slip can load the
// rubber in shear. A sliding brush still gets its ordinary Coulomb impulse.
struct Traction {
    double grip, elastic;
    double gain(double stopDemand, double compressionLimit) const {
        if (elastic==0 || compressionLimit<=0) return grip;
        return grip+elastic*std::clamp(1-stopDemand/compressionLimit,0.,1.);
    }
};

struct Response {
    double restitution;
    Traction traction;
};

Response compress(Rubber r, double closing, double projection) {
    const double grip = std::clamp(r.grip,0.,1.);
    const double elastic = std::clamp(r.tangentialReturn,0.,1.);
    const bool loaded = r.compressionOnset>0;
    // At a corner only the component of compression along the blade axis
    // loads the sponge. Slip along the face cannot change normal rebound.
    const double speed = loaded ? std::max(0.,closing*projection-r.compressionOnset) : closing;
    const double e = std::clamp(r.restitution,0.,1.) /
                     (r.lossSpeed>0 ? detail::norm2(1.,speed/r.lossSpeed) : 1.);
    if (!loaded) return {e,{grip*(1+elastic),0}};
    return {e,{grip,closing>0 ? grip*elastic*(speed/closing) : 0}};
}

// In the optional free-blade model K maps a unit impulse to the change
// of relative contact velocity. K is symmetric positive definite. Its
// three columns include translational and rotational terms of both bodies.
struct Recoil {
    Vec impulse, deltaVelocity, deltaOmega;
    Vec tangential{};
    double normalImpulse{};
    bool limited{};
};

Recoil freeBlade(const Sweep& path, const Sample& hit, Vec arm, Vec rel, double vn,
                 double restitution, double friction, Traction traction) {
    const auto& b = path.blade;
    const double m = b.effectiveMass;
    const double a = b.halfWidth, h = b.halfHeight, d = b.halfDepth;
    const Vec moment{m*(h*h/4+d*d/3),m*(a*a/4+d*d/3),m*(a*a+h*h)/4};
    const Basis frame{rotate(path.axes.x,b.omega,hit.t),rotate(path.axes.y,b.omega,hit.t),
                      rotate(path.axes.z,b.omega,hit.t)};
    const Vec n = hit.normal;
    auto spin = [&](Vec impulse) {
        const Vec t = frame.local(cross(arm,impulse));
        return frame.world({t.x/moment.x,t.y/moment.y,t.z/moment.z});
    };
    auto response = [&](Vec j) {
        const Vec tangent = j-n*dot(j,n);
        return j*(1/mass+1/m)+tangent*(1.5/mass)+cross(spin(j),arm);
    };
    const double normalLoad = -vn/dot(n,response(n));
    const Vec compression = n*normalLoad;
    const Vec bounce = compression*(1+restitution);
    // With no traction the entire impulse is fixed by the normal
    // constraint. The tangential solve cannot affect the result.
    const double normalBounce = normalLoad*(1+restitution);
    if (friction==0 || traction.grip==0) {
        const Vec remaining = rel+response(compression);
        return {bounce,bounce*(-1/m),spin(bounce)*(-1),{},normalBounce,
                traction.grip>0 && norm(cross(n,remaining))>1e-12};
    }
    const Vec x = response({1,0,0}), y = response({0,1,0}), z = response({0,0,1});
    const double det = dot(x,cross(y,z));
    const Vec stop = Vec{dot(rel,cross(y,z)),dot(rel,cross(z,x)),dot(rel,cross(x,y))}*(-1/det);

    // stop and compression both remove the closing normal velocity. Their
    // difference adds tangential braking without altering normal restitution.
    // The correction is K-orthogonal to the normal impulse and minimizes
    // tangential energy at scale 1. Scales in [0,2] remain passive.
    const Vec brake = stop-compression;
    const double normalBrake = dot(n,brake);
    const Vec tangent = brake-n*normalBrake;
    // Include the change in normal load from the off-centre impulse
    // both at maximum compression and in the final Coulomb bound.
    const double demand = norm(tangent)-friction*normalBrake;
    const double gain = traction.gain(demand,friction*normalLoad);
    const double cap = friction*dot(n,bounce);
    const bool limited = gain*demand>cap;
    const double scale = limited ? cap/demand : gain;
    const Vec j = bounce+brake*scale;
    return {j,j*(-1/m),spin(j)*(-1),tangent*scale,
            normalBounce+normalBrake*scale,limited};
}

inline Contact resolve(const Sweep& path, Sample hit) {
    const Blade& blade = path.blade;
    BallState ball = path.ball;
    ball.velocity = ball.velocity + path.arc.velocity(hit.t);
    ball.spin = ball.spin + path.arc.spinRate*hit.t;
    const Vec arm = rotate(path.axes.world(hit.closestPoint),blade.omega,hit.t);
    const Vec point = blade.center + blade.velocity*hit.t + arm;
    const Vec surfaceV = blade.velocity + cross(blade.omega,arm);
    const Vec n = hit.normal, r = n*(-radius);
    // A spherical ball's spin contributes only to slip. Project center
    // velocity before adding the much larger tangential velocity, so a
    // shallow hit cannot lose normal precision to cancellation.
    const Vec centerRel = ball.velocity - surfaceV;
    const double vn = dot(centerRel,n);
    const Vec rolling = cross(ball.spin,r);
    const Vec slip = (centerRel - n*vn) + rolling;
    const double slipSpeed = norm(slip);
    // Weight by the squared projection of the contact normal on the
    // blade axis. This blends face and rim response continuously as the
    // ball rolls around the sharp geometric corner.
    const double projection = std::clamp(hit.faceDot,-1.0,1.0);
    const double weight = path.handle ? 0 : projection*projection;
    const Surface side = path.handle ? Surface::Handle : weight<0.5 ? Surface::Edge :
                         (projection<0 ? Surface::Back : Surface::Front);
    const Rubber rubber = projection<0 ? blade.back : blade.front;
    const auto blend = [weight](double rim, double face) {
        return rim*(1-weight)+face*weight;
    };
    const auto rim = compress(blade.rim,-vn,1);
    const auto face = compress(rubber,-vn,std::abs(projection));
    const double e = blend(rim.restitution,face.restitution);
    const double mu = std::max(0.0,blend(blade.rim.friction,rubber.friction));
    const Traction traction{blend(rim.traction.grip,face.traction.grip),
                            blend(rim.traction.elastic,face.traction.elastic)};
    Recoil response{};
    if (blade.effectiveMass>0) {
        response = freeBlade(path,hit,arm,centerRel+rolling,vn,e,mu,traction);
    } else {
        // For a prescribed surface and thin shell I = 2mr²/3 the
        // tangential inverse mass is 2.5/m.
        const double jn = -(1+e)*mass*vn;
        const double stop = mass*slipSpeed/2.5;
        const double demand = stop*traction.gain(stop,-mu*mass*vn);
        const double jt = std::min(mu*jn,demand);
        response.normalImpulse = jn;
        response.limited = demand>mu*jn;
        response.tangential = slip*(slipSpeed>0 ? -jt/slipSpeed : 0);
        response.impulse = n*jn+response.tangential;
    }
    const Vec impulse = response.impulse;
    BallState out = ball;
    out.position = point-r;
    out.velocity = out.velocity + impulse*(1/mass);
    // The normal reaction goes through the center. Apply only the
    // friction torque, preserving spin exactly when there is no traction.
    out.spin = out.spin + cross(r,response.tangential)*(1.5/(mass*radius*radius));
    return {true,hit.t,side,point,n,surfaceV,impulse,out,weight,
            response.deltaVelocity,response.deltaOmega,
            response.normalImpulse,response.limited,
            hit.t==0 ? std::max(0.,dot(out.position-ball.position,n)) : 0};
}


// Returns the first closing contact on a linear or cubic flight segment.
// Each segment must be uninterrupted by other collisions.
Contact solve(const BallState& ball, const Blade& blade, double seconds, Arc arc, const GripShape* handle) {
    if (!(blade.effectiveMass>=0 && std::isfinite(blade.effectiveMass) &&
          blade.halfWidth>0 && blade.halfHeight>0 && blade.halfDepth>0 &&
          std::isfinite(blade.halfWidth+blade.halfHeight+blade.halfDepth))) return {};
    const Vec offset = ball.position-blade.center;
    const Vec speed = ball.velocity-blade.velocity;
    const double v2 = dot(speed,speed);
    const double closestTime = v2>0 ? std::clamp(-dot(offset,speed)/v2,0.0,seconds) : 0;
    const double acceleration = arc.acceleration(seconds);
    const double deviation = 0.5*acceleration*seconds*seconds;
    const double extent = handle ? detail::norm2(handle->low,handle->bottom) :
        detail::norm2(std::max(blade.halfWidth,blade.halfHeight),blade.halfDepth);
    const double bound = extent+radius+gapTolerance+deviation;
    if (!(norm(offset+speed*closestTime)<=bound && std::isfinite(v2) &&
          std::isfinite(bound) && finite(blade.front) && finite(blade.back) &&
          finite(blade.rim))) return {};
    const Vec right = cross(blade.up,blade.normal);
    if (!(norm(right)>1e-10 && norm(blade.normal)>1e-10)) return {};
    const Vec x = right*(1/norm(right)), z = blade.normal*(1/norm(blade.normal));
    const double omega = norm(blade.omega);
    if (handle) {
        // Any point of the grip moves at most extent*angle under rotation.
        // Bound the entire translated segment in the initial blade frame.
        const double pad = radius+gapTolerance+deviation+extent*omega*seconds;
        const auto gap = [&](Vec axis, double lo, double hi) {
            const double a = dot(axis,offset), b = a+dot(axis,speed)*seconds;
            return std::max(0.0,std::max(lo-std::max(a,b),std::min(a,b)-hi));
        };
        const double dy = gap(blade.up,handle->low,handle->high);
        if (dy>pad) return {};
        const double dx = gap(x,-handle->bottom,handle->bottom);
        const double dz = gap(z,-.73*handle->bottom,.73*handle->bottom);
        if (dx*dx+dy*dy+dz*dz>pad*pad) return {};
    }
    const double distance = std::max(norm(offset),norm(offset+speed*seconds))+deviation;
    const double speedBound = norm(speed)+acceleration*seconds;
    const Sweep path{ball,blade,{x,cross(z,x),z},offset,speed,
                     acceleration+omega*(2*speedBound+omega*distance),seconds,
                     acceleration*seconds+2*speedBound+omega*distance,arc,handle};
    if (!std::isfinite(path.accelerationBound)) return {};
    // No point on the blade can reach a sphere outside its expanded
    // normal slab. On a translating blade the slab entry time is exact.
    if (!handle && path.projectedBound(z)==0 && dot(speed,z)==0 &&
        std::abs(dot(offset,z))>=blade.halfDepth+radius-penetrationTolerance) return {};
    if (!handle && omega == 0 && acceleration == 0) {
        const double height = dot(offset,z);
        const double side = height<0 ? -1 : 1;
        const double gap = std::abs(height)-blade.halfDepth-radius;
        if (gap>gapTolerance) {
            const double closing = -side*dot(speed,z);
            if (closing<=0 || closing*seconds<gap-gapTolerance) return {};
            const double time = std::min(seconds,gap/closing);
            Vec p = path.axes.local(offset+speed*time);
            const double u = p.x/blade.halfWidth, v = p.y/blade.halfHeight;
            if (u*u+v*v<=1) {
                // Outside the ellipse a nearly parallel path may still
                // close quickly against a different normal at the rim.
                if (closing<=closingTolerance) return {};
                p.z = side*blade.halfDepth;
                return resolve(path,{time,0,-closing,p,z*side,side});
            }
        }
    }
    auto sample = path.sample(0);
    double start = 0;
    if (sample.gap<=gapTolerance) {
        if (sample.rate < -closingTolerance) return resolve(path,sample);
        // A straight path cannot re-enter a separating, translating blade.
        if (path.accelerationBound<=0) return {};
        // Skip to the peak of the lower bound g(0) + g'(0)t - A t²/2.
        // Inside the wood the distance to the solid stays zero until
        // exit. The recovery normal's speed is not a distance derivative.
        const double opening = sample.gap == -radius ? 0 : std::max(0.0,sample.rate);
        start = opening/path.accelerationBound;
        if (start>=seconds) return {};
        if (sample.gap+0.5*opening*start<=gapTolerance) {
            if (!handle && path.staysOnHead(distance)) return {};
            // Differentiate the product of the inverse rotation and
            // relative cubic four times. The cubic alone has no remainder.
            const double fourth = omega*(24*norm(arc.cubic)+omega*(6*acceleration+
                                  omega*(4*speedBound+omega*distance)));
            if (!path.findClearance(sample,path.sample(seconds),fourth,32,start)) return {};
        }
    }
    if (path.search(start,seconds,32,sample)) {
        // Even a small penetration can bias a fast glancing impact's
        // normal. Refine only confirmed crossings, keeping a closing
        // witness strictly inside the interval with a smaller residual.
        for (int i=0; i<3 && sample.gap < -1e-15; ++i) {
            const double t = sample.t-sample.gap/sample.rate;
            if (!(t>start && t<sample.t)) break;
            const auto next = path.sample(t);
            if (next.rate>=-closingTolerance || std::abs(next.gap)>=-sample.gap) break;
            sample = next;
        }
        return resolve(path,sample);
    }
    return {};
}

bool normalize(Quat& q) {
    const double length = std::sqrt(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w);
    if (!(length>1e-10 && std::isfinite(length))) return false;
    q = {q.x/length,q.y/length,q.z/length,q.w/length};
    return true;
}

Vec transform(Quat q, Vec v) {
    const Vec axis{q.x,q.y,q.z};
    return v+cross(axis,cross(axis,v)+v*q.w)*2;
}

Vec angularVelocity(Quat a, Quat b, double dt) {
    // World delta quaternion = end * conjugate(start). q and -q describe
    // the same pose, so always take the shortest arc.
    const Vec u{a.x,a.y,a.z}, v{b.x,b.y,b.z};
    const double cosine = a.w*b.w+dot(u,v);
    const Vec axis = v*a.w-u*b.w+cross(u,v);
    const double sine = norm(axis);
    if (sine<1e-14) return {};
    const double angle = 2*detail::arcTangent(sine,std::abs(cosine));
    // At exactly half a turn the shortest arc is ambiguous. Use the
    // first nonzero component to keep q and -q physically equivalent.
    const double first = axis.x!=0 ? axis.x : (axis.y!=0 ? axis.y : axis.z);
    const bool reverse = cosine<0 || (cosine==0 && first<0);
    return axis*((reverse ? -angle : angle)/(sine*dt));
}

Contact query(const BallState& ball, const PlayerState& from, const PlayerState& to,
              double seconds, const Equipment& equipment, Arc arc) {
    if (!(seconds>0 && std::isfinite(seconds) && finite(ball) &&
          finite(from.paddle) && finite(to.paddle))) return {};
    // Most queries have a ball well away from both players. Reject those
    // before computing a rotation or testing the three convex components.
    // This L1 radius bounds the head and the shifted grip in every pose.
    const double head = std::max(equipment.halfWidth,equipment.halfHeight)+equipment.halfDepth;
    const double handle = equipment.includeHandle ? equipment.halfHeight+.126 : 0;
    const double reach = std::max(head,handle)+radius+gapTolerance;
    const auto clear = [=](double a, double b, double q, double c) {
        const double pad = reach+seconds*seconds*(std::abs(q)+seconds*std::abs(c));
        return std::min(a,b)>pad || std::max(a,b)<-pad;
    };
    const Vec start = ball.position-from.paddle;
    const Vec end = ball.position+ball.velocity*seconds-to.paddle;
    if (clear(start.z,end.z,arc.quadratic.z,arc.cubic.z) ||
        clear(start.x,end.x,arc.quadratic.x,arc.cubic.x) ||
        clear(start.y,end.y,arc.quadratic.y,arc.cubic.y)) return {};
    Quat a = from.rotation, b = to.rotation;
    if (!normalize(a) || !normalize(b)) return {};
    const Blade blade{equipment,from.paddle,(to.paddle-from.paddle)*(1/seconds),
                      angularVelocity(a,b,seconds),transform(a,{0,0,1}),transform(a,{0,1,0})};
    Contact hit = solve(ball,blade,seconds,arc,nullptr);
    if (equipment.includeHandle) {
        for (GripShape shape : {grip,band}) {
            // Keep the same neck overlap when changing head height.
            const double shift = .079-blade.halfHeight;
            shape.low += shift;
            shape.high += shift;
            // Nothing later than a known contact can change the winner.
            const double horizon = hit.hit ? hit.time : seconds;
            const Contact handle = solve(ball,blade,horizon,arc,&shape);
            if (!handle.hit) continue;
            // At the blade/neck or shaft/band overlap, choose the deeper
            // time-zero correction rather than selecting by part order.
            if (!hit.hit || handle.time<hit.time ||
                (horizon==0 && norm(handle.outgoing.position-ball.position)>
                               norm(hit.outgoing.position-ball.position))) hit = handle;
        }
    }
    if (hit.hit && !(finite(hit.outgoing) && finite(hit.impulse) &&
                     std::isfinite(hit.normalImpulse) && hit.normalImpulse>=0 &&
                     finite(hit.deltaVelocity) && finite(hit.deltaOmega) &&
                     finite(hit.point) && finite(hit.surfaceVelocity))) return {};
    return hit;
}

} // namespace

Contact sweep(const BallState& ball, const PlayerState& from, const PlayerState& to,
              double seconds, const Equipment& equipment) {
    return query(ball,from,to,seconds,equipment,{});
}

Contact sweepFlight(const BallState& start, const BallState& end,
                    const PlayerState& from, const PlayerState& to,
                    double dt, const Equipment& equipment) {
    if (!(dt>0 && std::isfinite(dt) && finite(end))) return {};
    const Vec dv = end.velocity-start.velocity;
    const Vec residual = (end.position-start.position)*(1/dt)-start.velocity;
    const Arc arc{(residual*3-dv)*(1/dt),(dv-residual*2)*(1/(dt*dt)),
                  (end.spin-start.spin)*(1/dt)};
    if (!(finite(arc.quadratic) && finite(arc.cubic) && finite(arc.spinRate))) return {};
    return query(start,from,to,dt,equipment,arc);
}

StudioEvent apply(BallState& ball, const Contact& contact, int side, std::uint32_t tick) {
    ball = contact.outgoing;
    return {tick,Kind::paddle,side,contact.point,norm(ball.velocity)};
}

} // namespace tt::paddle
