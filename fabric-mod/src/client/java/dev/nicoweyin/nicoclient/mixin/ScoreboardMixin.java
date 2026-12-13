package dev.nicoweyin.nicoclient.mixin;

import dev.nicoweyin.nicoclient.NicoClientMod;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.numbers.BlankFormat;
import net.minecraft.network.chat.numbers.NumberFormat;
import net.minecraft.world.scores.Objective;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Scoreboard: hides the red score numbers, or the whole sidebar. */
@Mixin(Gui.class)
public abstract class ScoreboardMixin {
    @Inject(method = "renderScoreboardSidebar", at = @At("HEAD"), cancellable = true)
    private void nicoclient$hideScoreboard(GuiGraphics graphics, DeltaTracker delta, CallbackInfo ci) {
        if (NicoClientMod.MODULES.scoreboard.enabled && NicoClientMod.MODULES.scoreHide.on()) ci.cancel();
    }

    @Redirect(method = "displayScoreboardSidebar", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/scores/Objective;numberFormatOrDefault(Lnet/minecraft/network/chat/numbers/NumberFormat;)Lnet/minecraft/network/chat/numbers/NumberFormat;"))
    private NumberFormat nicoclient$hideNumbers(Objective objective, NumberFormat fallback) {
        if (NicoClientMod.MODULES.scoreboard.enabled && NicoClientMod.MODULES.scoreNumbers.on()) return BlankFormat.INSTANCE;
        return objective.numberFormatOrDefault(fallback);
    }
}
