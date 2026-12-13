package dev.nicoweyin.nicoclient.mixin;

import dev.nicoweyin.nicoclient.NicoClientMod;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Durability Numbers: the uses left, small in the corner of each tool in the hotbar. */
@Mixin(Gui.class)
public abstract class HotbarDurabilityMixin {
    @Inject(method = "renderSlot", at = @At("TAIL"))
    private void nicoclient$durability(GuiGraphics g, int x, int y, DeltaTracker delta, Player player, ItemStack stack, int seed, CallbackInfo ci) {
        String text = NicoClientMod.durabilityText(stack);
        if (text == null) return;
        var font = Minecraft.getInstance().font;
        float left = (float) (stack.getMaxDamage() - stack.getDamageValue()) / stack.getMaxDamage();
        int color = left > 0.5f ? 0xFF7CE38B : left > 0.25f ? 0xFFF2C14E : 0xFFFF5A5A;
        g.pose().pushMatrix();
        g.pose().translate(x, y);
        g.pose().scale(0.5f, 0.5f);
        g.drawString(font, text, 1, 1, color, true);
        g.pose().popMatrix();
    }
}
