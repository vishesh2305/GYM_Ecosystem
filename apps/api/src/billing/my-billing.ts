import { withTenant, type DbHandle } from "@gym/db";
import { and, desc, eq } from "@gym/db/orm";
import { invoices } from "@gym/db/schema";
import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Res,
} from "@nestjs/common";
import type { FastifyReply } from "fastify";
import { myMembership, type MyGym } from "../access/my-gyms";
import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/auth.types";
import { contracts } from "../common/contracts";
import { ZodPipe } from "../common/zod.pipe";
import { MembersService } from "../membership/members.service";
import { DB } from "../tokens";
import { AutopayService, type Actor, type MandateOut } from "./autopay";
import { memberBalance, sendPdf, withLines, type InvoiceOut } from "./invoices.controller";
import { OnlinePaymentsService } from "./online-payments.service";

type MyInvoiceParams = { orgId: string; invoiceId: string };

/**
 * A member's own invoices, dues and payments at one gym (member app). Everything is limited to the member
 * record linked to the caller (`myMembership`): another member's invoice is a 404, like one that does not exist.
 */
@Controller("me/gyms/:orgId")
export class MyBillingController {
  constructor(
    @Inject(DB) private readonly db: DbHandle,
    @Inject(OnlinePaymentsService) private readonly online: OnlinePaymentsService,
    @Inject(AutopayService) private readonly autopay: AutopayService,
    @Inject(MembersService) private readonly members: MembersService,
  ) {}

  @Get("invoices")
  async list(
    @CurrentAuth() auth: AuthContext,
    @Param(new ZodPipe(contracts.listMyInvoices.params)) params: { orgId: string },
  ): Promise<InvoiceOut[]> {
    const gym = await myMembership(this.db.db, auth.userId, params.orgId);
    return withTenant(this.db.db, gym.orgId, async (tx) =>
      withLines(
        tx,
        await tx
          .select()
          .from(invoices)
          .where(eq(invoices.memberId, gym.memberId))
          .orderBy(desc(invoices.id)),
      ),
    );
  }

  @Get("balance")
  async balance(
    @CurrentAuth() auth: AuthContext,
    @Param(new ZodPipe(contracts.getMyBalance.params)) params: { orgId: string },
  ): Promise<{ balancePaise: number }> {
    const gym = await myMembership(this.db.db, auth.userId, params.orgId);
    return withTenant(this.db.db, gym.orgId, (tx) => memberBalance(tx, gym.memberId));
  }

  @Get("invoices/:invoiceId/pdf")
  @Header("content-type", "application/pdf")
  async pdf(
    @CurrentAuth() auth: AuthContext,
    @Param(new ZodPipe(contracts.getMyInvoicePdf.params)) params: MyInvoiceParams,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Buffer> {
    const gym = await myMembership(this.db.db, auth.userId, params.orgId);
    const invoice = await this.myInvoice(gym, params.invoiceId);
    const [out] = await withTenant(this.db.db, gym.orgId, (tx) => withLines(tx, [invoice]));
    if (!out) throw new NotFoundException("Invoice not found");
    return sendPdf(reply, out);
  }

  @Post("invoices/:invoiceId/pay-online")
  @HttpCode(201)
  async payOnline(
    @CurrentAuth() auth: AuthContext,
    @Param(new ZodPipe(contracts.payMyInvoiceOnline.params)) params: MyInvoiceParams,
  ) {
    const gym = await myMembership(this.db.db, auth.userId, params.orgId);
    return this.online.startFor(gym.orgId, await this.myInvoice(gym, params.invoiceId));
  }

  @Post("invoices/:invoiceId/pay-autopay")
  @HttpCode(201)
  async payWithAutopay(
    @CurrentAuth() auth: AuthContext,
    @Param(new ZodPipe(contracts.payMyInvoiceWithAutopay.params)) params: MyInvoiceParams,
  ) {
    const gym = await myMembership(this.db.db, auth.userId, params.orgId);
    const invoice = await this.myInvoice(gym, params.invoiceId);
    const member = await this.members.findById(gym.orgId, gym.memberId);
    return this.autopay.startFor(gym.orgId, invoice, member, this.actor(auth));
  }

  @Get("autopay")
  async currentAutopay(
    @CurrentAuth() auth: AuthContext,
    @Param(new ZodPipe(contracts.getMyAutopay.params)) params: { orgId: string },
  ): Promise<MandateOut> {
    const gym = await myMembership(this.db.db, auth.userId, params.orgId);
    return this.autopay.currentFor(gym.orgId, gym.memberId);
  }

  @Delete("autopay")
  @HttpCode(204)
  async cancelAutopay(
    @CurrentAuth() auth: AuthContext,
    @Param(new ZodPipe(contracts.cancelMyAutopay.params)) params: { orgId: string },
  ): Promise<void> {
    const gym = await myMembership(this.db.db, auth.userId, params.orgId);
    await this.autopay.cancelFor(gym.orgId, gym.memberId, this.actor(auth));
  }

  private actor(auth: AuthContext): Actor {
    return { actorType: "member", actorId: auth.userId };
  }

  /** One of the caller's own invoices at this gym, or 404. */
  private async myInvoice(gym: MyGym, invoiceId: string) {
    const [row] = await withTenant(this.db.db, gym.orgId, (tx) =>
      tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.memberId, gym.memberId))),
    );
    if (!row) throw new NotFoundException("Invoice not found");
    return row;
  }
}
