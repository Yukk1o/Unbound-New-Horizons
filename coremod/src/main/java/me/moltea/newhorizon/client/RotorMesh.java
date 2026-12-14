package me.moltea.newhorizon.client;

import java.util.EnumMap;
import java.util.Map;

import it.unimi.dsi.fastutil.floats.FloatArrayList;
import net.minecraft.core.Direction;

/**
 * 汽轮机转子的真 3D 网格烘焙（一个格子 = 一级叶轮）。
 *
 * <p>坐标系：<b>标准帧 = 轴沿 +X</b>。烘焙时按 {@link Direction.Axis} 把顶点和法线
 * 一次性映射到方块局部系（相对格心），渲染端只需要「平移到格心 + 绕轴转角度」。
 * 三个轴各烘一份并缓存，因此光源方向始终相对世界固定，叶尖高光不会随机器朝向乱跑。
 *
 * <p>一级叶轮 = 连续轮毂圆筒 + 两端闷盖 + 轮盘（外缘柱面 + 两侧环形端面）+ 18 片叶片。
 * 叶片不是一块平板：<b>3 段叶展 × 2 段弦向</b>的曲面片，带扭转（根部 24° → 尖部 52°）、
 * 轴向前倾、沿弦向的弯度 camber、从根到尖的厚度渐变，所以转动时是一片片扫过去，
 * 而不是一个风车。
 *
 * <p>着色：{@code entityCutoutNoCull} 这条管线不带方向光（只用 lightmap），
 * 所以明暗<b>烘进顶点色</b>——固定主光 + 顶面补光，暗面兜底 0.55（再低就发黑了），
 * 盘面再叠一层「内暗外亮」的径向渐变，避免整块死平。
 */
final class RotorMesh {

    /** 单顶点浮点数：x y z u v r g b nx ny nz。 */
    static final int STRIDE = 11;

    /** 叶片数：真机一级 40 片以上，1 格尺度上 18 片是「密而不糊」的极限。 */
    private static final int BLADES = 18;
    /** 圆周细分。 */
    private static final int SEG = 16;
    /** 叶片：叶展分段 / 弦向分段。 */
    private static final int NS = 3;
    private static final int NC = 2;

    private static final float R_HUB = 0.260F;
    private static final float R_DISC = 0.660F;
    private static final float R_ROOT = 0.640F;
    // 缸体内腔半宽 1.5 格（直径 5 的筒、壁厚 1），叶尖留 0.3 格间隙
    private static final float R_TIP = 1.180F;
    private static final float DISC_T = 0.220F;
    private static final float BLADE_T = 0.042F;
    /** 轮毂闷盖内缩量（藏在筒里，只在整条轴两端看得到）。 */
    private static final float CAP_X = 0.452F;

    // 主光：上方偏前偏右
    private static final float LX = 0.36F;
    private static final float LY = 0.80F;
    private static final float LZ = 0.48F;

    // ---- 端点轴承箱（只有整条轴最外那两格才画，静止不转；几何以格心严格对称）----
    /** 箱体半径。 */
    private static final float B_R = 0.442F;
    /** 两端法兰半径（不超 0.5，避免插进相邻框架）。 */
    private static final float B_F = 0.484F;
    /** 箱体半长（居中，不偏向任何一侧）。 */
    private static final float B_X = 0.400F;
    /** 法兰外表面。 */
    private static final float B_FX = 0.478F;
    /** 轴颈过孔半径：轮毂 0.26，留 0.012 间隙。 */
    private static final float B_BORE = 0.272F;
    /** 轴颈半径。 */
    private static final float B_SHAFT = 0.186F;
    /** 轴端位置：比法兰内缩 0.022，轴头不露出结构外表面。 */
    private static final float B_SHAFT_END = 0.456F;

    private static final Map<Direction.Axis, float[]> CACHE = new EnumMap<>(Direction.Axis.class);
    private static final Map<Direction.Axis, float[]> END_POS = new EnumMap<>(Direction.Axis.class);
    private static final Map<Direction.Axis, float[]> END_NEG = new EnumMap<>(Direction.Axis.class);

    private RotorMesh() {
    }

    static float[] get(Direction.Axis axis) {
        return CACHE.computeIfAbsent(axis, RotorMesh::build);
    }

    /**
     * 端点轴承座网格。
     *
     * @param outPositive 轴承座朝外的那一侧是不是 + 轴方向
     */
    static float[] bearing(Direction.Axis axis, boolean outPositive) {
        final Map<Direction.Axis, float[]> cache = outPositive ? END_POS : END_NEG;
        final float s = outPositive ? 1.0F : -1.0F;
        return cache.computeIfAbsent(axis, a -> buildBearing(a, s));
    }

    // ---------------- 组装一级叶轮 ----------------

    private static float[] build(Direction.Axis axis) {
        final FloatArrayList out = new FloatArrayList(16384);
        hub(out, axis);
        caps(out, axis);
        disc(out, axis);
        blades(out, axis);
        return out.toFloatArray();
    }

    // ---------------- 端点轴承座 ----------------

    /**
     * 轴承座：把露在结构端面的轴头包起来，看上去像「轴装进轴承箱」而不是一根光柱。
     *
     * <p>标准帧仍是<b>轴沿 +X、朝外 = +X</b>；{@code s = -1} 时做 {@code (x,y,z) → (-x,y,-z)}，
     * 这是绕 Y 轴 180° 的**合法旋转**（行列式 +1），所以面朝向和绕序都不用翻。
     *
     * <p>构造：内孔柱面（朝轴）→ 外壳柱面 → 朝外的端盖法兰（r 0.484，6 颗螺栓）→
     * 内侧环形端面 → 底部一块竖直筋板 + 一块落地底板（压在下面一格框架上）。
     * 半径全部 ≤ 0.5，避免插进相邻的框架 / 玻璃方块造成穿模。
     */
    private static float[] buildBearing(Direction.Axis axis, float s) {
        final FloatArrayList out = new FloatArrayList(8192);
        final float[] shell = {0.55F, 0.58F, 0.63F};
        final float[] flange = {0.63F, 0.66F, 0.71F};
        final float[] rib = {0.58F, 0.61F, 0.66F};
        final float[] foot = {0.47F, 0.50F, 0.55F};
        final float[] bolt = {0.82F, 0.84F, 0.88F};
        final float[] shaft = {0.64F, 0.67F, 0.72F};

        // 轴颈：两端各缩进法兰 0.022（轴头藏在法兰孔里，不戳到结构外表面）
        bearingBand(out, axis, s, B_SHAFT, -B_SHAFT_END, B_SHAFT_END, false, shaft, 0.0F, 1.0F);
        // 轴端封盖（不封会顺着孔看穿整根空心轴）
        bearingRing(out, axis, s, 0.004F, B_SHAFT, -B_SHAFT_END, -1.0F, shaft);
        bearingRing(out, axis, s, 0.004F, B_SHAFT, B_SHAFT_END, 1.0F, shaft);
        // 内孔（法线朝轴）
        bearingBand(out, axis, s, B_BORE, -B_FX, B_FX, true, shell, 0.06F, 0.94F);
        // 箱体柱面
        bearingBand(out, axis, s, B_R, -B_X, B_X, false, shell, 0.06F, 0.94F);
        // 两端法兰柱面
        bearingBand(out, axis, s, B_F, -B_FX, -B_X, false, flange, 0.0F, 0.10F);
        bearingBand(out, axis, s, B_F, B_X, B_FX, false, flange, 0.90F, 1.0F);
        // 两端台阶环（箱体→法兰）
        bearingRing(out, axis, s, B_R, B_F, -B_X, -1.0F, flange);
        bearingRing(out, axis, s, B_R, B_F, B_X, 1.0F, flange);
        // 两端法兰端面（带中心孔）
        bearingRing(out, axis, s, B_BORE, B_F, -B_FX, -1.0F, flange);
        bearingRing(out, axis, s, B_BORE, B_F, B_FX, 1.0F, flange);

        // 四条纵向加强筋：关于格心对称，±Y / ±Z 各一条
        final float rx0 = -B_X + 0.030F;
        final float rx1 = B_X - 0.030F;
        final float rIn = B_R - 0.042F;
        final float rOut = B_F - 0.006F;
        final float rw = 0.072F;
        bearingBox(out, axis, s, rx0, rx1, rIn, rOut, -rw, rw, rib);
        bearingBox(out, axis, s, rx0, rx1, -rOut, -rIn, -rw, rw, rib);
        bearingBox(out, axis, s, rx0, rx1, -rw, rw, rIn, rOut, rib);
        bearingBox(out, axis, s, rx0, rx1, -rw, rw, -rOut, -rIn, rib);

        // 两端各 6 颗端盖螺栓（均布在 r=0.400）
        for (int side = 0; side < 2; side++) {
            final float x = side == 0 ? -B_FX : B_FX;
            final float out0 = side == 0 ? x - 0.018F : x;
            final float out1 = side == 0 ? x : x + 0.018F;
            for (int i = 0; i < 6; i++) {
                final double a = Math.PI * 2.0 * i / 6.0 + Math.PI / 6.0;
                final float cy = (float) (Math.cos(a) * 0.400);
                final float cz = (float) (Math.sin(a) * 0.400);
                final float r = 0.029F;
                bearingBox(out, axis, s, out0, out1, cy - r, cy + r, cz - r, cz + r, bolt);
            }
        }

        // 方形落地底座（比圆壳宽，从端面能看见两侧露出的肩）
        bearingBox(out, axis, s, -B_X - 0.020F, B_X + 0.020F, -0.500F, -0.398F,
                -0.478F, 0.478F, foot);
        // 底座上的两条竖直筋（把底座和圆壳连起来）
        bearingBox(out, axis, s, -B_X + 0.02F, B_X - 0.02F, -0.430F, -0.250F,
                0.286F, 0.342F, foot);
        bearingBox(out, axis, s, -B_X + 0.02F, B_X - 0.02F, -0.430F, -0.250F,
                -0.342F, -0.286F, foot);
        return out.toFloatArray();
    }

    /** 以格心为原点、轴沿 +X 的柱面（内/外法线按 {@code inward} 决定）。 */
    private static void bearingBand(FloatArrayList out, Direction.Axis axis, float s,
                                    float r, float x0, float x1, boolean inward,
                                    float[] col, float v0, float v1) {
        for (int i = 0; i < SEG; i++) {
            final double a0 = Math.PI * 2.0 * i / SEG;
            final double a1 = Math.PI * 2.0 * (i + 1) / SEG;
            final double am = (a0 + a1) * 0.5;
            final float y0 = (float) (Math.cos(a0) * r);
            final float z0 = (float) (Math.sin(a0) * r);
            final float y1 = (float) (Math.cos(a1) * r);
            final float z1 = (float) (Math.sin(a1) * r);
            final float dir = inward ? -1.0F : 1.0F;
            final float hy = (float) Math.cos(am) * dir;
            final float hz = (float) Math.sin(am) * dir;
            final float u0 = (float) i / SEG;
            final float u1 = (float) (i + 1) / SEG;
            // 顶亮底暗的柱面 AO
            final float ao0 = 0.84F + 0.16F * Math.max(0.0F, y0 / r);
            final float ao1 = 0.84F + 0.16F * Math.max(0.0F, y1 / r);
            quad(out, axis,
                    tf(s, x0, y0, z0), tf(s, x0, y1, z1),
                    tf(s, x1, y1, z1), tf(s, x1, y0, z0),
                    u0, v0, u1, v1,
                    col[0], col[1], col[2],
                    ao0, ao1, ao1, ao0,
                    0.0F, hy, hz);
        }
    }

    /** 垂直于轴的环形端面（{@code nxSign} = 法线轴向符号）。 */
    private static void bearingRing(FloatArrayList out, Direction.Axis axis, float s,
                                    float rIn, float rOut, float x, float nxSign,
                                    float[] col) {
        for (int i = 0; i < SEG; i++) {
            final double a0 = Math.PI * 2.0 * i / SEG;
            final double a1 = Math.PI * 2.0 * (i + 1) / SEG;
            final float y0i = (float) (Math.cos(a0) * rIn);
            final float z0i = (float) (Math.sin(a0) * rIn);
            final float y0o = (float) (Math.cos(a0) * rOut);
            final float z0o = (float) (Math.sin(a0) * rOut);
            final float y1i = (float) (Math.cos(a1) * rIn);
            final float z1i = (float) (Math.sin(a1) * rIn);
            final float y1o = (float) (Math.cos(a1) * rOut);
            final float z1o = (float) (Math.sin(a1) * rOut);
            final float u0 = (float) i / SEG;
            final float u1 = (float) (i + 1) / SEG;
            final float ao0 = 0.84F + 0.16F * (float) Math.max(0.0D, Math.cos(a0));
            final float ao1 = 0.84F + 0.16F * (float) Math.max(0.0D, Math.cos(a1));
            quad(out, axis,
                    tf(s, x, y0i, z0i), tf(s, x, y0o, z0o),
                    tf(s, x, y1o, z1o), tf(s, x, y1i, z1i),
                    u0, 0.0F, u1, 1.0F,
                    col[0], col[1], col[2],
                    ao0, ao0, ao1, ao1,
                    nxSign, 0.0F, 0.0F);
        }
    }

    /** 轴对齐的六面盒子。 */
    private static void bearingBox(FloatArrayList out, Direction.Axis axis, float s,
                                   float x0, float x1, float y0, float y1, float z0, float z1,
                                   float[] col) {
        final float r = col[0];
        final float g = col[1];
        final float b = col[2];
        // -Y
        quad(out, axis, tf(s, x0, y0, z0), tf(s, x1, y0, z0), tf(s, x1, y0, z1), tf(s, x0, y0, z1),
                0.0F, 0.0F, 1.0F, 1.0F, r, g, b, 0.62F, 0.62F, 0.62F, 0.62F, 0.0F, -1.0F, 0.0F);
        // +Y
        quad(out, axis, tf(s, x0, y1, z0), tf(s, x0, y1, z1), tf(s, x1, y1, z1), tf(s, x1, y1, z0),
                0.0F, 0.0F, 1.0F, 1.0F, r, g, b, 1.0F, 1.0F, 1.0F, 1.0F, 0.0F, 1.0F, 0.0F);
        // -Z
        quad(out, axis, tf(s, x0, y0, z0), tf(s, x0, y1, z0), tf(s, x1, y1, z0), tf(s, x1, y0, z0),
                0.0F, 0.0F, 1.0F, 1.0F, r, g, b, 0.78F, 0.90F, 0.90F, 0.78F, 0.0F, 0.0F, -1.0F);
        // +Z
        quad(out, axis, tf(s, x0, y0, z1), tf(s, x1, y0, z1), tf(s, x1, y1, z1), tf(s, x0, y1, z1),
                0.0F, 0.0F, 1.0F, 1.0F, r, g, b, 0.78F, 0.78F, 0.90F, 0.90F, 0.0F, 0.0F, 1.0F);
        // -X
        quad(out, axis, tf(s, x0, y0, z0), tf(s, x0, y0, z1), tf(s, x0, y1, z1), tf(s, x0, y1, z0),
                0.0F, 0.0F, 1.0F, 1.0F, r, g, b, 0.78F, 0.78F, 0.90F, 0.90F, -1.0F, 0.0F, 0.0F);
        // +X
        quad(out, axis, tf(s, x1, y0, z0), tf(s, x1, y1, z0), tf(s, x1, y1, z1), tf(s, x1, y0, z1),
                0.0F, 0.0F, 1.0F, 1.0F, r, g, b, 0.78F, 0.90F, 0.90F, 0.78F, 1.0F, 0.0F, 0.0F);
    }

    /** 标准帧（轴 +X）上的一点 → 端点方向变换后的点。 */
    private static float[] tf(float s, float x, float y, float z) {
        return new float[]{s * x, y, s * z};
    }

    /** 轮毂：沿轴向通长的圆筒（相邻格半径一致，接缝天然对齐）。 */
    private static void hub(FloatArrayList out, Direction.Axis axis) {
        for (int i = 0; i < SEG; i++) {
            final double a0 = Math.PI * 2.0 * i / SEG;
            final double a1 = Math.PI * 2.0 * (i + 1) / SEG;
            final float c0 = (float) (Math.cos(a0) * R_HUB);
            final float s0 = (float) (Math.sin(a0) * R_HUB);
            final float c1 = (float) (Math.cos(a1) * R_HUB);
            final float s1 = (float) (Math.sin(a1) * R_HUB);
            quad(out, axis,
                    new float[]{-0.5F, c0, s0}, new float[]{-0.5F, c1, s1},
                    new float[]{0.5F, c1, s1}, new float[]{0.5F, c0, s0},
                    (float) i / SEG, 0.0F, (float) (i + 1) / SEG, 1.0F,
                    0.52F, 0.55F, 0.60F, 1.0F, 1.0F, 1.0F, 1.0F,
                    0.0F, c0 + c1, s0 + s1);
        }
    }

    /** 轮毂两端的闷盖（每格都画，中间那些被筒壁挡掉，只有整条轴两端看得见）。 */
    private static void caps(FloatArrayList out, Direction.Axis axis) {
        for (int side = 0; side < 2; side++) {
            final float x = side == 0 ? -CAP_X : CAP_X;
            final float hint = side == 0 ? -1.0F : 1.0F;
            for (int i = 0; i < SEG; i++) {
                final double a0 = Math.PI * 2.0 * i / SEG;
                final double a1 = Math.PI * 2.0 * (i + 1) / SEG;
                final float[] centre = {x, 0.0F, 0.0F};
                final float[] p0 = {x, (float) (Math.cos(a0) * R_HUB), (float) (Math.sin(a0) * R_HUB)};
                final float[] p1 = {x, (float) (Math.cos(a1) * R_HUB), (float) (Math.sin(a1) * R_HUB)};
                // 中心亮、边缘暗：看起来像带倒角的轴头，而不是一块黑饼
                quad(out, axis, centre, p0, p1, centre,
                        0.0F, 0.0F, 1.0F, 1.0F,
                        0.50F, 0.53F, 0.58F, 1.0F, 1.0F, 0.58F, 0.58F,
                        hint, 0.0F, 0.0F);
            }
        }
    }

    /** 轮盘：外缘柱面 + 两侧环形端面（端面用顶点色做「内暗外亮」的径向渐变）。 */
    private static void disc(FloatArrayList out, Direction.Axis axis) {
        final float half = DISC_T * 0.5F;
        for (int i = 0; i < SEG; i++) {
            final double a0 = Math.PI * 2.0 * i / SEG;
            final double a1 = Math.PI * 2.0 * (i + 1) / SEG;
            final float c0 = (float) (Math.cos(a0) * R_DISC);
            final float s0 = (float) (Math.sin(a0) * R_DISC);
            final float c1 = (float) (Math.cos(a1) * R_DISC);
            final float s1 = (float) (Math.sin(a1) * R_DISC);
            // 外缘
            quad(out, axis,
                    new float[]{-half, c0, s0}, new float[]{-half, c1, s1},
                    new float[]{half, c1, s1}, new float[]{half, c0, s0},
                    (float) i / SEG, 0.0F, (float) (i + 1) / SEG, 1.0F,
                    0.94F, 0.96F, 1.00F, 1.0F, 1.0F, 1.0F, 1.0F,
                    0.0F, c0 + c1, s0 + s1);
            // 两侧端面（环）
            final float uc0 = (float) (Math.cos(a0) * R_HUB);
            final float us0 = (float) (Math.sin(a0) * R_HUB);
            final float uc1 = (float) (Math.cos(a1) * R_HUB);
            final float us1 = (float) (Math.sin(a1) * R_HUB);
            for (int side = 0; side < 2; side++) {
                final float x = side == 0 ? -half : half;
                final float hint = side == 0 ? -1.0F : 1.0F;
                quad(out, axis,
                        new float[]{x, uc0, us0}, new float[]{x, c0, s0},
                        new float[]{x, c1, s1}, new float[]{x, uc1, us1},
                        (float) i / SEG, 0.0F, (float) (i + 1) / SEG, 1.0F,
                        0.92F, 0.93F, 0.96F, 0.58F, 1.0F, 1.0F, 0.58F,
                        hint, 0.0F, 0.0F);
            }
        }
    }

    /** 18 片扭转叶片：每片 = 压力面 + 吸力面（各 3×2 曲面片）+ 前后缘 + 叶尖。 */
    private static void blades(FloatArrayList out, Direction.Axis axis) {
        for (int k = 0; k < BLADES; k++) {
            final double th = Math.PI * 2.0 * k / BLADES;
            final float cy = (float) Math.cos(th);
            final float cz = (float) Math.sin(th);
            final float ty = (float) -Math.sin(th);
            final float tz = (float) Math.cos(th);

            // 压力面 / 吸力面
            for (int side = 1; side >= -1; side -= 2) {
                final float tr = side > 0 ? 0.96F : 0.88F;
                final float tg = side > 0 ? 0.98F : 0.91F;
                final float tb = side > 0 ? 1.00F : 0.97F;
                for (int i = 0; i < NS; i++) {
                    final float u0 = (float) i / NS;
                    final float u1 = (float) (i + 1) / NS;
                    // 叶根压暗、叶尖提亮：一片叶子自己也有渐变，不是一整块同色
                    final float ao0 = 0.80F + 0.20F * u0;
                    final float ao1 = 0.80F + 0.20F * u1;
                    for (int j = 0; j < NC; j++) {
                        final float v0 = -0.5F + (float) j / NC;
                        final float v1 = -0.5F + (float) (j + 1) / NC;
                        final float[] p00 = bladePoint(cy, cz, ty, tz, u0, v0, side);
                        final float[] p10 = bladePoint(cy, cz, ty, tz, u1, v0, side);
                        final float[] p11 = bladePoint(cy, cz, ty, tz, u1, v1, side);
                        final float[] p01 = bladePoint(cy, cz, ty, tz, u0, v1, side);
                        final double phi = Math.toRadians(24.0 + 28.0 * (u0 + u1) * 0.5F);
                        final float cp = (float) Math.cos(phi);
                        final float sp = (float) Math.sin(phi);
                        quad(out, axis, p00, p10, p11, p01,
                                u0, 1.0F - (v0 + 0.5F), u1, 1.0F - (v1 + 0.5F),
                                tr, tg, tb, ao0, ao1, ao1, ao0,
                                cp * side, -ty * sp * side, -tz * sp * side);
                    }
                }
            }

            // 前缘（来流侧）/ 后缘
            for (int edge = 0; edge < 2; edge++) {
                final float v = edge == 0 ? -0.5F : 0.5F;
                final float sgn = edge == 0 ? -1.0F : 1.0F;
                for (int i = 0; i < NS; i++) {
                    final float u0 = (float) i / NS;
                    final float u1 = (float) (i + 1) / NS;
                    final double phi = Math.toRadians(24.0 + 28.0 * (u0 + u1) * 0.5F);
                    final float cp = (float) Math.cos(phi);
                    final float sp = (float) Math.sin(phi);
                    quad(out, axis,
                            bladePoint(cy, cz, ty, tz, u0, v, 1.0F),
                            bladePoint(cy, cz, ty, tz, u1, v, 1.0F),
                            bladePoint(cy, cz, ty, tz, u1, v, -1.0F),
                            bladePoint(cy, cz, ty, tz, u0, v, -1.0F),
                            0.0F, 0.0F, 1.0F, 1.0F,
                            0.74F, 0.77F, 0.84F, 1.0F, 1.0F, 1.0F, 1.0F,
                            sgn * sp, sgn * ty * cp, sgn * tz * cp);
                }
            }

            // 叶尖（按弦向分两段，带一点弧度）
            for (int j = 0; j < NC; j++) {
                final float v0 = -0.5F + (float) j / NC;
                final float v1 = -0.5F + (float) (j + 1) / NC;
                quad(out, axis,
                        bladePoint(cy, cz, ty, tz, 1.0F, v0, 1.0F),
                        bladePoint(cy, cz, ty, tz, 1.0F, v1, 1.0F),
                        bladePoint(cy, cz, ty, tz, 1.0F, v1, -1.0F),
                        bladePoint(cy, cz, ty, tz, 1.0F, v0, -1.0F),
                        0.0F, 0.0F, 1.0F, 1.0F,
                        0.92F, 0.94F, 1.00F, 1.0F, 1.0F, 1.0F, 1.0F,
                        cy, 0.0F, cz);
            }
        }
    }

    /**
     * 叶片上一点。
     *
     * @param u    叶展 0（叶根）→ 1（叶尖）
     * @param v    弦向 -0.5（前缘）→ +0.5（后缘）
     * @param side +1 压力面 / -1 吸力面
     */
    private static float[] bladePoint(float cy, float cz, float ty, float tz,
                                      float u, float v, float side) {
        final float r = R_ROOT + (R_TIP - R_ROOT) * u;
        final float chord = 0.40F - 0.16F * u;
        // 扭转角：叶根 24° → 叶尖 52°
        final double phi = Math.toRadians(24.0 + 28.0 * u);
        final float cp = (float) Math.cos(phi);
        final float sp = (float) Math.sin(phi);
        // 轴向前倾，越靠叶尖越偏
        final float lean = 0.07F * u * u;
        // 弦向弯度：中弧线拱起，叶片才不是一块平板
        final float camber = 0.035F * (1.0F - 0.5F * u) * (float) Math.sin(Math.PI * (v + 0.5F));
        final float halfT = side * BLADE_T * (1.0F - 0.35F * u) * 0.5F;
        final float offset = halfT + camber;
        final float axial = sp * (chord * v) + lean + cp * offset;
        final float tangential = cp * (chord * v) - sp * offset;
        return new float[]{
                axial,
                cy * r + ty * tangential,
                cz * r + tz * tangential,
        };
    }

    // ---------------- 顶点写出 ----------------

    /**
     * 写一个四边形（按 a→b→c→d 顺序，自动算平面法线；hint 用于把法线翻到朝外那一侧）。
     */
    private static void quad(FloatArrayList out, Direction.Axis axis,
                             float[] a, float[] b, float[] c, float[] d,
                             float u0, float v0, float u1, float v1,
                             float tr, float tg, float tb,
                             float ao0, float ao1, float ao2, float ao3,
                             float hx, float hy, float hz) {
        float e1x = b[0] - a[0];
        float e1y = b[1] - a[1];
        float e1z = b[2] - a[2];
        float e2x = c[0] - a[0];
        float e2y = c[1] - a[1];
        float e2z = c[2] - a[2];
        float nx = e1y * e2z - e1z * e2y;
        float ny = e1z * e2x - e1x * e2z;
        float nz = e1x * e2y - e1y * e2x;
        float len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (len < 1.0E-6F) {
            nx = hx;
            ny = hy;
            nz = hz;
            len = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (len < 1.0E-6F) {
                nx = 0.0F;
                ny = 1.0F;
                nz = 0.0F;
                len = 1.0F;
            }
        }
        nx /= len;
        ny /= len;
        nz /= len;
        final float hintLen = (float) Math.sqrt(hx * hx + hy * hy + hz * hz);
        if (hintLen > 1.0E-6F && (nx * hx + ny * hy + nz * hz) < 0.0F) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
        }

        // 法线映射到方块局部系后再算光，机器转 90° 也不会换错高光位置
        final float wx = mapX(axis, nx, ny, nz);
        final float wy = mapY(axis, nx, ny, nz);
        final float wz = mapZ(axis, nx, ny, nz);
        final float lit = Math.max(0.0F, wx * LX + wy * LY + wz * LZ);
        float shade = 0.55F + 0.45F * lit;
        // 顶面补一点天光感，暗面不至于死平
        shade *= 0.95F + 0.10F * Math.max(0.0F, wy);
        shade = Math.min(1.0F, shade);

        vertex(out, axis, a, u0, v0, tr * shade * ao0, tg * shade * ao0, tb * shade * ao0, nx, ny, nz);
        vertex(out, axis, b, u1, v0, tr * shade * ao1, tg * shade * ao1, tb * shade * ao1, nx, ny, nz);
        vertex(out, axis, c, u1, v1, tr * shade * ao2, tg * shade * ao2, tb * shade * ao2, nx, ny, nz);
        vertex(out, axis, d, u0, v1, tr * shade * ao3, tg * shade * ao3, tb * shade * ao3, nx, ny, nz);
    }

    private static void vertex(FloatArrayList out, Direction.Axis axis, float[] p,
                               float u, float v, float r, float g, float b,
                               float nx, float ny, float nz) {
        out.add(mapX(axis, p[0], p[1], p[2]));
        out.add(mapY(axis, p[0], p[1], p[2]));
        out.add(mapZ(axis, p[0], p[1], p[2]));
        out.add(u);
        out.add(v);
        out.add(Math.min(1.0F, Math.max(0.0F, r)));
        out.add(Math.min(1.0F, Math.max(0.0F, g)));
        out.add(Math.min(1.0F, Math.max(0.0F, b)));
        out.add(mapX(axis, nx, ny, nz));
        out.add(mapY(axis, nx, ny, nz));
        out.add(mapZ(axis, nx, ny, nz));
    }

    // 标准帧（轴 +X）→ 方块局部系

    private static float mapX(Direction.Axis axis, float x, float y, float z) {
        switch (axis) {
            case Y:
                return -y;
            case Z:
                return z;
            default:
                return x;
        }
    }

    private static float mapY(Direction.Axis axis, float x, float y, float z) {
        switch (axis) {
            case Y:
                return x;
            default:
                return y;
        }
    }

    private static float mapZ(Direction.Axis axis, float x, float y, float z) {
        switch (axis) {
            case Z:
                return -x;
            case Y:
                return z;
            default:
                return z;
        }
    }
}
