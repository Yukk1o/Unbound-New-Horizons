package me.moltea.newhorizon.item;

import java.util.List;
import net.minecraft.ChatFormatting;
import net.minecraft.core.component.DataComponents;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.util.Mth;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
import net.minecraft.world.item.component.CustomData;

/**
 * 货运无人机 T1（轻型）。
 *
 * <p>T1 定稿数据（2026-12-06 21:49）：MV 档 / 物品 16 种 / 流体·化学品各 4 种 × 2000mB /
 * 60s 一次性卸货 / 自带电池 1,228,800 FE（恰好一趟任务，卸完即空）/ 永久复用。
 *
 * <p>能量存在 {@code minecraft:custom_data} 的 {@code DroneEnergy} 里，由
 * {@code ModCapabilities} 注册成 {@code Capabilities.EnergyStorage.ITEM}，
 * 船坞（MBD 机器）可以通过标准 FE 能力读写，无需专门接口。
 */
public class CargoDroneLightItem extends Item {
   /** 自带电池容量：恰好够一趟任务（4 个 T1 蓄电池各充一次）。 */
   public static final int CAPACITY = 1_228_800;

   private static final String TAG_ENERGY = "DroneEnergy";

   public CargoDroneLightItem(Properties properties) {
      super(properties);
   }

   private static CompoundTag data(ItemStack stack) {
      return stack.getOrDefault(DataComponents.CUSTOM_DATA, CustomData.EMPTY).copyTag();
   }

   public static int getEnergy(ItemStack stack) {
      return Mth.clamp(data(stack).getInt(TAG_ENERGY), 0, CAPACITY);
   }

   public static void setEnergy(ItemStack stack, int value) {
      CompoundTag tag = data(stack);
      tag.putInt(TAG_ENERGY, Mth.clamp(value, 0, CAPACITY));
      stack.set(DataComponents.CUSTOM_DATA, CustomData.of(tag));
   }

   /** 充能：返回实际接收量。 */
   public static int insert(ItemStack stack, int amount, boolean simulate) {
      if (amount <= 0) {
         return 0;
      }
      int stored = getEnergy(stack);
      int accepted = Math.min(amount, CAPACITY - stored);
      if (accepted <= 0) {
         return 0;
      }
      if (!simulate) {
         setEnergy(stack, stored + accepted);
      }
      return accepted;
   }

   /** 放电：返回实际取出量。 */
   public static int extract(ItemStack stack, int amount, boolean simulate) {
      if (amount <= 0) {
         return 0;
      }
      int stored = getEnergy(stack);
      int taken = Math.min(amount, stored);
      if (taken <= 0) {
         return 0;
      }
      if (!simulate) {
         setEnergy(stack, stored - taken);
      }
      return taken;
   }

   @Override
   public boolean isBarVisible(ItemStack stack) {
      int energy = getEnergy(stack);
      return energy > 0 && energy < CAPACITY;
   }

   @Override
   public int getBarWidth(ItemStack stack) {
      return Math.round(13.0F * getEnergy(stack) / (float) CAPACITY);
   }

   @Override
   public int getBarColor(ItemStack stack) {
      float ratio = getEnergy(stack) / (float) CAPACITY;
      if (ratio > 0.5F) {
         return 0xFF3ECFDC;   // 青：电量充足
      }
      if (ratio > 0.2F) {
         return 0xFFE0A93C;   // 橙：偏低
      }
      return 0xFFD9534F;      // 红：快空
   }

   @Override
   public void appendHoverText(ItemStack stack, Item.TooltipContext context, List<Component> tooltip, TooltipFlag flag) {
      tooltip.add(Component.translatable("tooltip.unbound.cargo_drone_light.tier").withStyle(ChatFormatting.GRAY));
      tooltip.add(Component.translatable(
            "tooltip.unbound.cargo_drone_light.energy",
            String.format("%,d", getEnergy(stack)),
            String.format("%,d", CAPACITY)
      ).withStyle(ChatFormatting.AQUA));
   }
}
