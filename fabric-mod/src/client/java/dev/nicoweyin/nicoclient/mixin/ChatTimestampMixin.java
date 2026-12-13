package dev.nicoweyin.nicoclient.mixin;

import dev.nicoweyin.nicoclient.NicoClientMod;
import net.minecraft.ChatFormatting;
import net.minecraft.client.GuiMessage;
import net.minecraft.client.gui.components.ChatComponent;
import net.minecraft.client.GuiMessageTag;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MessageSignature;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

/** Chat Timestamps and Compact Chat. Both change the incoming message, so they run in one place and in a fixed order. */
@Mixin(ChatComponent.class)
public abstract class ChatTimestampMixin {
    /** The text of the last message as the server sent it, how often it came in a row, and its line in the chat. */
    @Unique private static String nicoclient$lastText = null;
    @Unique private static int nicoclient$repeats = 1;
    @Unique private static GuiMessage nicoclient$lastLine = null;

    @ModifyVariable(method = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;Lnet/minecraft/client/GuiMessageTag;)V", at = @At("HEAD"), argsOnly = true, ordinal = 0)
    private Component nicoclient$timestamp(Component message) {
        Component result = message;
        String text = message.getString();
        if (NicoClientMod.MODULES.compactChat.enabled && !text.isBlank()) {
            List<GuiMessage> all = ((ChatComponentAccessor) (Object) this).nicoclient$allMessages();
            // Only when the copy is still the newest line; anything in between starts a new count.
            if (text.equals(nicoclient$lastText) && !all.isEmpty() && all.get(0) == nicoclient$lastLine) {
                all.remove(0);
                ((ChatComponentAccessor) (Object) this).nicoclient$refresh();
                nicoclient$repeats++;
                result = message.copy().append(Component.literal(" (x" + nicoclient$repeats + ")").withStyle(ChatFormatting.GRAY));
            } else nicoclient$repeats = 1;
        }
        nicoclient$lastText = text;
        if (!NicoClientMod.MODULES.chatTime.enabled) return result;
        String pattern = NicoClientMod.MODULES.chat24.on() ? "HH:mm:ss" : "HH:mm";
        String time = LocalTime.now().format(DateTimeFormatter.ofPattern(pattern));
        return Component.literal("[" + time + "] ").withStyle(ChatFormatting.DARK_GRAY).append(result);
    }

    @Inject(method = "addMessage(Lnet/minecraft/network/chat/Component;Lnet/minecraft/network/chat/MessageSignature;Lnet/minecraft/client/GuiMessageTag;)V", at = @At("TAIL"))
    private void nicoclient$rememberLine(Component message, MessageSignature signature, GuiMessageTag tag, CallbackInfo ci) {
        List<GuiMessage> all = ((ChatComponentAccessor) (Object) this).nicoclient$allMessages();
        nicoclient$lastLine = all.isEmpty() ? null : all.get(0);
    }

}
