package dev.nicoweyin.nicoclient;

import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.network.chat.Component;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Totem Pop Counter: counts how many totems each player used since their last death. */
public final class TotemPops {
    private static final Map<UUID, Integer> POPS = new HashMap<>();
    private static ClientLevel world;

    private TotemPops() {}

    /** Called on the game thread for every entity event the server sends. */
    public static void onEntityEvent(Entity entity, byte event) {
        Minecraft client = Minecraft.getInstance();
        if (client.level != world) { POPS.clear(); world = client.level; }
        if (!(entity instanceof Player player) || !NicoClientMod.MODULES.totemPops.enabled) return;
        boolean self = player == client.player;
        if (event == 35) {
            int count = POPS.merge(player.getUUID(), 1, Integer::sum);
            if (!self || NicoClientMod.MODULES.totemSelf.on())
                say(Component.literal(player.getName().getString()).withStyle(ChatFormatting.GOLD)
                        .append(Component.literal(" popped " + count + (count == 1 ? " totem" : " totems")).withStyle(ChatFormatting.YELLOW)));
        } else if (event == 3) {
            Integer count = POPS.remove(player.getUUID());
            if (count != null && (!self || NicoClientMod.MODULES.totemSelf.on()))
                say(Component.literal(player.getName().getString()).withStyle(ChatFormatting.GOLD)
                        .append(Component.literal(" died after popping " + count + (count == 1 ? " totem" : " totems")).withStyle(ChatFormatting.RED)));
        }
    }

    private static void say(Component text) {
        Minecraft.getInstance().gui.getChat().addMessage(Component.literal("[NicoClient] ").withStyle(ChatFormatting.LIGHT_PURPLE).append(text));
    }

    /** Pops of a player since their last death, for the Target HUD. */
    public static int pops(Player player) {
        return POPS.getOrDefault(player.getUUID(), 0);
    }

    /** For the game test. */
    public static void reset() { POPS.clear(); }
}
