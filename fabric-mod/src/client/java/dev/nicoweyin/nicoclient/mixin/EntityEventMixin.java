package dev.nicoweyin.nicoclient.mixin;

import dev.nicoweyin.nicoclient.TotemPops;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.network.protocol.game.ClientboundEntityEventPacket;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Totem Pop Counter. On every return, which is only reached on the game thread. */
@Mixin(ClientPacketListener.class)
public abstract class EntityEventMixin {
    @Inject(method = "handleEntityEvent", at = @At("RETURN"))
    private void nicoclient$totemPop(ClientboundEntityEventPacket packet, CallbackInfo ci) {
        Minecraft client = Minecraft.getInstance();
        if (client.level == null) return;
        Entity entity = packet.getEntity(client.level);
        if (entity != null) TotemPops.onEntityEvent(entity, packet.getEventId());
    }
}
