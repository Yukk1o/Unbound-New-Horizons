package me.moltea.newhorizon.mbd;

import com.lowdragmc.lowdraglib2.misc.FluidStorage;
import com.lowdragmc.mbd2.api.block.RotationState;
import com.lowdragmc.mbd2.api.capability.recipe.IO;
import com.lowdragmc.mbd2.api.recipe.MBDRecipeType;
import com.lowdragmc.mbd2.common.event.MBDRegistryEvent;
import com.lowdragmc.mbd2.common.machine.MBDMachine;
import com.lowdragmc.mbd2.common.machine.definition.MBDMachineDefinition;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigBlockProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigItemProperties;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigMachineSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.ConfigRecipeLogicSettings;
import com.lowdragmc.mbd2.common.machine.definition.config.MachineState;
import com.lowdragmc.mbd2.common.machine.definition.config.toggle.ToggleCreativeTab;
import com.lowdragmc.mbd2.common.trait.ToggleAutoIO;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.fluid.FluidTankCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.forgeenergy.ForgeEnergyCapabilityTraitDefinition;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTrait;
import com.lowdragmc.mbd2.common.trait.item.ItemSlotCapabilityTraitDefinition;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTrait;
import com.lowdragmc.mbd2.integration.mekanism.trait.chemical.ChemicalTankCapabilityTraitDefinition;
import java.util.List;
import java.util.Map;
import mekanism.api.Action;
import mekanism.api.MekanismAPI;
import mekanism.api.chemical.Chemical;
import mekanism.api.chemical.ChemicalStack;
import me.moltea.newhorizon.NewHorizonCore;
import me.moltea.unbound.item.SuitItem;
import me.moltea.unbound.life.Suit;
import me.moltea.unbound.life.SuitModule;
import me.moltea.unbound.machine.Reserve;
import me.moltea.unbound.machine.air.Pipes;
import me.moltea.unbound.registry.ModComponents;
import net.minecraft.core.registries.Registries;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.tags.TagKey;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.material.Fluid;
import net.minecraft.world.phys.shapes.Shapes;
import net.neoforged.bus.api.SubscribeEvent;
import net.neoforged.fml.common.EventBusSubscriber;
import net.neoforged.neoforge.fluids.FluidStack;
import net.neoforged.neoforge.fluids.capability.IFluidHandler;

/**
 * 「基础灌装器 / 高级灌装器」—— MBD2 单方块机（2026-12-13 用户定稿）。
 *
 * <p><b>定位</b>：等价于 IE 灌装机（bottling machine）的单方块版本，拥有 IE 灌装机全部配方
 * （由 server 脚本从 {@code immersiveengineering:bottling_machine} 池镜像到本机的两条配方类型）。
 * 另有一条特殊功能：可用 LTX 氧气（流体 {@code ltxi:oxygen}，标签 {@code c:oxygen}）或 MEK 氧气
 * （化学品 {@code mekanism:oxygen}）为 UNBOUND 宇航服胸甲 {@code unbound:spacesuit_chestplate}
 * 及氧气罐模块（{@code TANK}=12000 / {@code TANK_LARGE}=24000）填充氧气。
 *
 * <p><b>GUI</b>：能量条 + 流体槽 + 物品进槽 + 物品出槽 + 进度箭头。
 * 接口：流体入（六面）、化学品入（六面，MEK 氧）、物品出（六面主动外推）、能量入（六面）。
 *
 * <p><b>功率</b>：基础 100,000 FE / 2048 FE/t；高级 150,000 FE / 5120 FE/t（标准规范）。
 * 机身：基础=现代化机器外壳、高级=高级现代化机器外壳（与基础/高级电路机器同款），
 * 正面沿用现有流体机械窗口贴图。
 */
@EventBusSubscriber(modid = NewHorizonCore.MODID, bus = EventBusSubscriber.Bus.MOD)
public final class FillingMachine {

    public static final ResourceLocation BASIC_ID = rl("basic_filling_machine");
    public static final ResourceLocation ADVANCED_ID = rl("advanced_filling_machine");
    public static final ResourceLocation BASIC_RECIPE = rl("basic_filling");
    public static final ResourceLocation ADVANCED_RECIPE = rl("advanced_filling");

    /** 标准功率：基础 100k/2048，高级 150k/5120。 */
    public static final int BASIC_FE_CAPACITY = 100_000;
    public static final int BASIC_FE_MAX_IN = 2_048;
    public static final int ADV_FE_CAPACITY = 150_000;
    public static final int ADV_FE_MAX_IN = 5_120;

    /** 灌氧物流：流体槽容量 / 化学品槽容量（mB）。 */
    private static final int O2_FLUID_CAP = 16_000;
    private static final long O2_CHEM_CAP = 16_000L;

    /** 灌氧能耗与速率：每 1 mB 氧气填充 10 点氧、消耗 FE_OXYGEN_COST FE。 */
    private static final int FE_PER_MB_OXYGEN = 4;
    private static final int OXYGEN_PER_MB = 10;
    /** 每 tick 最多填充的氧气流体 mB。 */
    private static final int O2_MB_PER_TICK = 50;

    /**
     * UNBOUND 分级氧气罐方块（unbound:oxygen_tank_mk1..mk4）的基础容量。
     * 对应 OxygenTankBlockEntity#baseTank() = 50000 × Mark.power()（MK1=1, MK2=2, MK3=4, MK4=8）。
     * 若物品已带 unbound:reserve 组件（从带升级卡的罐子拆下），优先使用其中的 tank 值。
     */
    private static final Map<String, Integer> OXYGEN_TANK_MK_CAP = Map.of(
            "oxygen_tank_mk1", 50_000,
            "oxygen_tank_mk2", 100_000,
            "oxygen_tank_mk3", 200_000,
            "oxygen_tank_mk4", 400_000);

    private static final ResourceLocation DEVICES_TAB =
            ResourceLocation.fromNamespaceAndPath("unbound", "devices");

    // trait 名
    public static final String TRAIT_ENERGY = "filler_energy";
    public static final String TRAIT_ITEM_IN = "filler_item_in";
    public static final String TRAIT_ITEM_OUT = "filler_item_out";
    public static final String TRAIT_FLUID_IN = "filler_fluid_in";
    public static final String TRAIT_CHEM_IN = "filler_chem_in";

    private static Chemical OXYGEN_CHEM;

    private FillingMachine() {
    }

    private static ResourceLocation rl(String path) {
        return ResourceLocation.fromNamespaceAndPath(NewHorizonCore.MODID, path);
    }

    // ==================== 注册 ====================

    @SubscribeEvent
    public static void onMachineRegistry(MBDRegistryEvent.Machine event) {
        event.register(build(BASIC_ID, "basic_filling_machine", BASIC_FE_CAPACITY, BASIC_FE_MAX_IN,
                "现代化机器外壳机身 · 流体/化学品氧 + 物品 → 灌装产物 / 宇航服充氧",
                "标准功率 100,000 FE · 2048 FE/t · 六面流体入 / 物品出"));
        event.register(build(ADVANCED_ID, "advanced_filling_machine", ADV_FE_CAPACITY, ADV_FE_MAX_IN,
                "高级现代化机器外壳机身 · 流体/化学品氧 + 物品 → 灌装产物 / 宇航服充氧",
                "标准功率 150,000 FE · 5120 FE/t · 六面流体入 / 物品出"));
    }

    @SubscribeEvent
    public static void onRecipeTypeRegistry(MBDRegistryEvent.MBDRecipeType event) {
        // JEI 页：物品进 1 + 流体进 1 → 物品出 1（与 IE 灌装机同构）
        event.register(new MBDRecipeType(BASIC_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 1, 1, 0, 0, 0))));
        event.register(new MBDRecipeType(ADVANCED_RECIPE)
                .setUiTemplate(MBDRecipeUi.page(new MBDRecipeUi.Spec(1, 1, 1, 0, 0, 0))));
    }

    private static MBDMachineDefinition build(ResourceLocation id, String model,
                                               int feCapacity, int feMaxIn,
                                               String line1, String line2) {
        MachineState root = MachineState.baseBuilder()
                .modelRenderer(rl("block/" + model))
                .shape(Shapes.block())
                .lightLevel(0)
                .child("working", w -> w.modelRenderer(rl("block/" + model + "_active")).lightLevel(5))
                .build();

        // 能量：只进不出；自定义 trait 负责灌氧耗电
        ForgeEnergyCapabilityTraitDefinition energy = new FillerEnergyDefinition(feCapacity, feMaxIn);
        // 物品进槽：六面可塞；自定义 trait 负责充氧
        ItemSlotCapabilityTraitDefinition itemIn = new FillerItemDefinition();
        // 物品出槽：六面主动外推
        ItemSlotCapabilityTraitDefinition itemOut = outDefinition();
        // 流体入槽（六面）
        FluidTankCapabilityTraitDefinition fluidIn = fluidInDefinition();
        // 化学品入槽（六面，MEK 氧气）
        ChemicalTankCapabilityTraitDefinition chemIn = chemInDefinition();

        ConfigMachineSettings settings = ConfigMachineSettings.builder()
                .machineLevel(0)
                .hasUI(true)
                .uiTemplate(MachineUiBuilder.fillingMachine("block.new_horizoncore." + model))
                .build();
        settings.addTraitDefinition(energy);
        settings.addTraitDefinition(itemIn);
        settings.addTraitDefinition(itemOut);
        settings.addTraitDefinition(fluidIn);
        settings.addTraitDefinition(chemIn);

        ConfigRecipeLogicSettings logic = ConfigRecipeLogicSettings.builder()
                .recipeType(id.equals(BASIC_ID) ? BASIC_RECIPE : ADVANCED_RECIPE)
                .threads(1)
                .consumeInputsAfterWorking(false)
                .enable(true)
                .build();

        return MBDMachineDefinition.builder()
                .id(id)
                .rootState(root)
                .blockProperties(ConfigBlockProperties.builder()
                        .rotationState(RotationState.NON_Y_AXIS)
                        .canOcclude(false)
                        .destroyTime(5.0F)
                        .explosionResistance(10.0F)
                        .build())
                .itemProperties(ConfigItemProperties.builder()
                        .useBlockLight(true)
                        .isGui3d(true)
                        .creativeTab(new ToggleCreativeTab(DEVICES_TAB))
                        .itemTooltips(List.of(
                                Component.literal("§7" + line1),
                                Component.literal("§8" + line2),
                                Component.literal("§8拥有 IE 灌装机全部配方；另可用氧气为宇航服胸甲 / 宇航服氧气瓶 / 氧气罐方块 MK1·MK4 充氧")))
                        .build())
                .machineSettings(() -> settings)
                .recipeLogicSettings(logic)
                .build();
    }

    // ==================== trait 定义 ====================

    private static ItemSlotCapabilityTraitDefinition outDefinition() {
        ItemSlotCapabilityTraitDefinition out = new ItemSlotCapabilityTraitDefinition();
        out.setName(TRAIT_ITEM_OUT);
        out.setSlotSize(3);
        out.setDropItems(true);
        out.setRecipeHandlerIO(IO.OUT);
        out.setGuiIO(IO.BOTH);
        out.getCapabilityIO().setAllIO(IO.OUT);
        ToggleAutoIO auto = out.getAutoIO();
        auto.setAllIO(IO.OUT);
        auto.setInterval(1);
        auto.setEnable(true);
        return out;
    }

    private static FluidTankCapabilityTraitDefinition fluidInDefinition() {
        FluidTankCapabilityTraitDefinition fluid = new FluidTankCapabilityTraitDefinition();
        fluid.setName(TRAIT_FLUID_IN);
        fluid.setTankSize(1);
        fluid.setCapacity(O2_FLUID_CAP);
        fluid.setRecipeHandlerIO(IO.IN);
        fluid.setGuiIO(IO.BOTH);
        fluid.getCapabilityIO().setAllIO(IO.IN);
        return fluid;
    }

    private static ChemicalTankCapabilityTraitDefinition chemInDefinition() {
        ChemicalTankCapabilityTraitDefinition chem = new ChemicalTankCapabilityTraitDefinition();
        chem.setName(TRAIT_CHEM_IN);
        chem.setTankSize(1);
        chem.setCapacity(O2_CHEM_CAP);
        chem.setRecipeHandlerIO(IO.IN);
        chem.setGuiIO(IO.BOTH);
        chem.getCapabilityIO().setAllIO(IO.IN);
        return chem;
    }

    private static final class FillerEnergyDefinition extends ForgeEnergyCapabilityTraitDefinition {
        private final int capacity;
        private final int maxIn;

        FillerEnergyDefinition(int capacity, int maxIn) {
            this.capacity = capacity;
            this.maxIn = maxIn;
            setName(TRAIT_ENERGY);
            setCapacity(capacity);
            setMaxReceive(maxIn);
            setMaxExtract(0);
            setRecipeHandlerIO(IO.IN);
            setGuiIO(IO.NONE);
            getCapabilityIO().setAllIO(IO.IN);
        }

        @Override
        public ForgeEnergyCapabilityTrait createTrait(MBDMachine machine) {
            return new FillerEnergyTrait(machine, this);
        }
    }

    private static final class FillerItemDefinition extends ItemSlotCapabilityTraitDefinition {
        FillerItemDefinition() {
            setName(TRAIT_ITEM_IN);
            setSlotSize(1);
            setDropItems(true);
            setRecipeHandlerIO(IO.IN);
            setGuiIO(IO.BOTH);
            getCapabilityIO().setAllIO(IO.IN);
        }

        @Override
        public ItemSlotCapabilityTrait createTrait(MBDMachine machine) {
            return new FillerItemTrait(machine, this);
        }
    }

    // ==================== 自定义 trait：灌氧 ====================

    /** 能量 trait：仅记录引用，供物品 trait 取电（灌氧耗电）。 */
    private static final class FillerEnergyTrait extends ForgeEnergyCapabilityTrait {
        FillerEnergyTrait(MBDMachine machine, ForgeEnergyCapabilityTraitDefinition definition) {
            super(machine, definition);
        }
    }

    /**
     * 物品进槽 trait：每个 tick 检查槽内是否为可灌氧物品（宇航服胸甲 / 氧气罐模块），
     * 若是且未满，则从流体槽（c:oxygen）或化学品槽（MEK oxygen）取氧并调用
     * {@link Suit#setOxygen(ItemStack, int)} 填充，同时扣除 FE。
     */
    private static final class FillerItemTrait extends ItemSlotCapabilityTrait {
        FillerItemTrait(MBDMachine machine, ItemSlotCapabilityTraitDefinition definition) {
            super(machine, definition);
        }

        @Override
        public void serverTick() {
            super.serverTick();
            MBDMachine machine = getMachine();
            if (machine == null || machine.getLevel() == null || machine.getLevel().isClientSide) {
                return;
            }
            ForgeEnergyCapabilityTrait energy = machine.getTraitByName(ForgeEnergyCapabilityTrait.class, TRAIT_ENERGY);
            FluidTankCapabilityTrait fluid = machine.getTraitByName(FluidTankCapabilityTrait.class, TRAIT_FLUID_IN);
            ChemicalTankCapabilityTrait chem = machine.getTraitByName(ChemicalTankCapabilityTrait.class, TRAIT_CHEM_IN);
            if (energy == null || energy.storage == null) {
                return;
            }

            for (int slot = 0; slot < storage.getSlots(); slot++) {
                ItemStack stack = storage.getStackInSlot(slot);
                if (stack.isEmpty()) {
                    continue;
                }

                // UNBOUND 分级氧气罐方块：氧气存在 unbound:reserve 的 fluid 字段
                String tankId = oxygenTankId(stack);
                if (tankId != null) {
                    fillOxygenTankBlock(stack, tankId, energy, fluid, chem);
                    continue;
                }

                // 宇航服胸甲 / 宇航服氧气瓶模块（氧气存在 Suit 组件）
                if (!isFillableSuitItem(stack)) {
                    continue;
                }
                int cap = Suit.tank(stack);
                int cur = Suit.oxygen(stack);
                if (cap <= 0 || cur >= cap) {
                    continue;
                }
                int got = drainOxygenMb(energy, fluid, chem, cap - cur);
                if (got <= 0) {
                    continue;
                }
                Suit.setOxygen(stack, Math.min(cap, cur + got * OXYGEN_PER_MB));
                energy.storage.extractEnergy(got * FE_PER_MB_OXYGEN, false);
                onContentsChanged();
            }
        }

        /** 从流体槽（c:oxygen / ltxi:oxygen）或 MEK 化学品槽抽取氧气，返回实际获得的 mB。 */
        private int drainOxygenMb(ForgeEnergyCapabilityTrait energy,
                                  FluidTankCapabilityTrait fluid,
                                  ChemicalTankCapabilityTrait chem,
                                  int wantOxygen) {
            int maxMb = Math.min(wantOxygen / OXYGEN_PER_MB, O2_MB_PER_TICK);
            maxMb = Math.min(maxMb, energy.storage.getEnergyStored() / FE_PER_MB_OXYGEN);
            if (maxMb <= 0) {
                return 0;
            }

            // 优先流体氧
            if (fluid != null && fluid.storages != null && fluid.storages.length > 0) {
                FluidStorage tank = fluid.storages[0];
                FluidStack fs = tank.getFluid();
                if (!fs.isEmpty() && isOxygenFluid(fs.getFluid(), fs)) {
                    int canDrain = Math.min(maxMb, fs.getAmount());
                    if (canDrain > 0) {
                        FluidStack drained = tank.drain(canDrain, IFluidHandler.FluidAction.EXECUTE);
                        if (!drained.isEmpty()) {
                            return drained.getAmount();
                        }
                    }
                }
            }

            // 其次 MEK 化学品氧
            if (chem != null && chem.storages != null && chem.storages.length > 0) {
                Chemical oxygen = oxygenChem();
                if (oxygen != null) {
                    ChemicalStack cs = chem.storages[0].getChemicalInTank(0);
                    if (!cs.isEmpty() && cs.is(oxygen)) {
                        int canDrain = (int) Math.min((long) maxMb, cs.getAmount());
                        if (canDrain > 0) {
                            ChemicalStack drained = chem.storages[0].extractChemical(canDrain, Action.EXECUTE);
                            if (!drained.isEmpty()) {
                                return (int) drained.getAmount();
                            }
                        }
                    }
                }
            }
            return 0;
        }

        /** 给氧气罐方块物品充氧：改写 unbound:reserve 的 fluid（并写入 oxygen 液体类型与容量）。 */
        private void fillOxygenTankBlock(ItemStack stack, String tankId,
                                         ForgeEnergyCapabilityTrait energy,
                                         FluidTankCapabilityTrait fluid,
                                         ChemicalTankCapabilityTrait chem) {
            Reserve reserve = stack.get(ModComponents.RESERVE.get());
            int cap = reserve != null && reserve.tank() > 0
                    ? reserve.tank()
                    : OXYGEN_TANK_MK_CAP.getOrDefault(tankId, 50_000);
            int cur = reserve == null ? 0 : Math.min(reserve.fluid(), cap);
            if (cap <= 0 || cur >= cap) {
                return;
            }
            int got = drainOxygenMb(energy, fluid, chem, cap - cur);
            if (got <= 0) {
                return;
            }
            Reserve base = reserve == null ? Reserve.EMPTY : reserve;
            stack.set(ModComponents.RESERVE.get(),
                    base.withFluid(Math.min(cap, cur + got * OXYGEN_PER_MB), cap, Pipes.Fluid.OXYGEN));
            energy.storage.extractEnergy(got * FE_PER_MB_OXYGEN, false);
            onContentsChanged();
        }
    }

    // ==================== 静态工具 ====================

    /**
     * 识别 UNBOUND 分级氧气罐方块物品（oxygen_tank_mk1..mk4），返回其路径名；非罐返回 null。
     * 创造氧气罐（oxygen_tank_creative）无限氧，无需填充。
     */
    private static String oxygenTankId(ItemStack stack) {
        if (stack.isEmpty()) {
            return null;
        }
        ResourceLocation id = BuiltInRegistries.ITEM.getKey(stack.getItem());
        if (id == null || !"unbound".equals(id.getNamespace())) {
            return null;
        }
        String path = id.getPath();
        return OXYGEN_TANK_MK_CAP.containsKey(path) ? path : null;
    }

    /**
     * 严格判定可灌氧物品：
     *   - 宇航服胸甲：SuitItem 且槽位为 CHEST
     *   - 氧气罐模块：SuitModule.of() == TANK / TANK_LARGE（MK1 / MK2）
     * 避免 Suit.tank() 对任意物品都返回基础值 6000 导致误灌。
     */
    private static boolean isFillableSuitItem(ItemStack stack) {
        if (stack.isEmpty()) {
            return false;
        }
        // 氧气罐模块 MK1 / MK2
        SuitModule module = SuitModule.of(stack);
        if (module == SuitModule.TANK || module == SuitModule.TANK_LARGE) {
            return true;
        }
        // 宇航服胸甲（含内置氧气罐）
        if (stack.getItem() instanceof SuitItem suit
                && suit.slot() == net.minecraft.world.entity.EquipmentSlot.CHEST) {
            return true;
        }
        return false;
    }

    private static final TagKey<Fluid> OXYGEN_TAG =
            TagKey.create(Registries.FLUID, ResourceLocation.fromNamespaceAndPath("c", "oxygen"));

    private static Chemical oxygenChem() {
        if (OXYGEN_CHEM == null) {
            OXYGEN_CHEM = MekanismAPI.CHEMICAL_REGISTRY.get(
                    ResourceLocation.fromNamespaceAndPath("mekanism", "oxygen"));
        }
        return OXYGEN_CHEM;
    }

    private static boolean isOxygenFluid(Fluid fluid, FluidStack stack) {
        if (fluid == null) {
            return false;
        }
        if (stack.is(OXYGEN_TAG)) {
            return true;
        }
        ResourceLocation id = BuiltInRegistries.FLUID.getKey(fluid);
        return id != null && ("ltxi:oxygen".equals(id.toString()) || "mekanism:oxygen".equals(id.toString()));
    }
}
