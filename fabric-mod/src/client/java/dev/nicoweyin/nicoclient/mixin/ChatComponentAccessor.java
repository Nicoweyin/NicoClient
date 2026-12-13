package dev.nicoweyin.nicoclient.mixin;

import net.minecraft.client.GuiMessage;
import net.minecraft.client.gui.components.ChatComponent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;
import org.spongepowered.asm.mixin.gen.Invoker;
import java.util.List;

/** Compact Chat removes the previous copy of a repeated message. */
@Mixin(ChatComponent.class)
public interface ChatComponentAccessor {
    @Accessor("allMessages") List<GuiMessage> nicoclient$allMessages();
    @Invoker("refreshTrimmedMessages") void nicoclient$refresh();
}
