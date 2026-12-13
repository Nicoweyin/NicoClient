package dev.nicoweyin.nicoclient.mixin;

import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** Where a container's panel sits, so Inventory Search can place its box and find the slots. */
@Mixin(AbstractContainerScreen.class)
public interface ContainerScreenAccessor {
    @Accessor("leftPos") int nicoclient$left();
    @Accessor("topPos") int nicoclient$top();
    @Accessor("imageWidth") int nicoclient$width();
}
