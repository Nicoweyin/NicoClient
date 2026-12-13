package dev.nicoweyin.nicoclient.mixin;

import dev.nicoweyin.nicoclient.NicoClientMod;
import net.minecraft.client.MouseHandler;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** While the zoom key is held, the scroll wheel zooms instead of switching hotbar slots. */
@Mixin(MouseHandler.class)
public abstract class MouseScrollMixin {
    @Inject(method = "onScroll", at = @At("HEAD"), cancellable = true)
    private void nicoclient$zoomScroll(long window, double xOffset, double yOffset, CallbackInfo ci) {
        if (NicoClientMod.onZoomScroll(yOffset)) ci.cancel();
    }
}
