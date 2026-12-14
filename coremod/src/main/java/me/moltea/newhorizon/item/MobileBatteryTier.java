package me.moltea.newhorizon.item;

/** 移动电池两档容量（2026-12-13 用户定稿）。 */
public enum MobileBatteryTier {
    /** 小型移动电池：10000 FE（1 万 FE）。 */
    SMALL(10_000),
    /** 中型移动电池：25000 FE（2.5 万 FE）。 */
    MEDIUM(25_000);

    private final int capacity;

    MobileBatteryTier(int capacity) {
        this.capacity = capacity;
    }

    public int capacity() {
        return capacity;
    }
}
