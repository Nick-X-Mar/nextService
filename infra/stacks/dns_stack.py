"""
DnsStack
========
The public DNS zone of nextservice.gr, in Route 53.

The domain stays registered at Pointer; only its name servers point here
(set at Pointer, the stack outputs them). Everything the domain resolves to is
declared below — this file *is* the zone, and a record added anywhere else
(the Plesk panel at Pointer included) is not served.

What lives in the zone:
  - Mail is still hosted at Pointer: MX, mail/webmail/mail2, the SRV records,
    SPF and Plesk's own DKIM key (`default._domainkey`) all point there.
  - Both stages send through SES as nextservice.gr, so each region's Easy DKIM
    CNAMEs are here — staging's and production's. They never change for the
    life of an identity (SES rotates the keys behind them).
  - www (since 2026-11-02) and the bare domain are served by Amplify
    (production): Amplify owns their records and its certificate's
    validation CNAMEs, so none is declared here. The bare domain only
    redirects to www (`apexRedirect` in src/middleware.ts); Pointer's old
    WordPress, which did that before, is no longer reached.

Deployed with the production stage only, so a bare `cdk deploy --all` (which
targets staging) can never touch live DNS. One zone serves both stages.

Copied record by record from Pointer's name servers on 2026-10-29 (24 records,
both servers identical, no DNSSEC). The values are unchanged; the TTL is
lowered from 1 day to 1 hour so the cutover propagates quickly.
"""

from aws_cdk import (
    Stack,
    CfnOutput,
    Duration,
    Fn,
    RemovalPolicy,
    aws_route53 as route53,
)
from constructs import Construct


DOMAIN = "nextservice.gr"

# Pointer's shared hosting (WordPress, mail.nextservice.gr) and its second MX.
POINTER_HOST_IP = "185.25.23.240"
POINTER_MAIL2_IP = "185.162.238.15"

# Easy DKIM tokens of the nextservice.gr SES identity in each stage's region:
# `aws sesv2 get-email-identity --email-identity nextservice.gr --region <r>`.
# Each token is CNAME'd to `<token>.<domain>`, the domain from SES_DKIM_DOMAINS.
SES_DKIM_TOKENS = {
    "staging": [  # eu-central-1, verified by hand before the stacks existed
        "e3qs26y3ad6nq5dc2hl6ma26wlnqp2bz",
        "zgpqlin7nikdnqtsdctpwnwf34mbbrvl",
        "fuwo4oqbemmuzsyx32uqxsacxxfl7dv4",
    ],
    "production": [  # eu-south-1, the Notifications stack's DomainIdentity
        "tfjgzvbz6ucnxwrqaskxnqikxrtvyjb2",
        "rmwemfhntsqldlhowuzdg6ql7aj5dscu",
        "5szlotvkaecxk6asytal55mhw3c4anag",
    ],
}

# Where the DKIM CNAMEs point. Regions launched after 2019 (Milan among them)
# sign with a regional domain, and SES only looks for that one: production's
# records pointed at the global domain and its verification failed. The
# Notifications stack's DkimRecord outputs print the exact targets.
SES_DKIM_DOMAINS = {
    "staging": "dkim.amazonses.com",
    "production": "dkim.eu-south-1.amazonses.com",
}

# Google Search Console ownership of the nextservice.gr domain property.
GOOGLE_SITE_VERIFICATION = "google-site-verification=Wuhcrj12sHz3pglHPcSOC_wRVwc8elIQzDAMFHqDXyY"

# Plesk's DKIM key for mail sent from the Pointer mailboxes. Longer than one
# 255-byte TXT string; CDK splits it into chunks on synth.
PLESK_DKIM_KEY = (
    "v=DKIM1; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA7uSdYiGLJST+JsN/BuH4AYhX8segj/"
    "VGNzKDALtdUvi9qH2on24DxWiTTr10JUuNOA9znFpdFfDbOvXfSDAVmabQk5cpvphCGc81BqZ24MGFHyq4RWev4X"
    "NfnrQyzHoUU3ht7gHvPOPMDAAJAvFuwIo97Jv93jGLb31M2FOssE4AHTj7gi3otm8XICzSwWzX+iS9zuoFvYJ49c"
    "foF9CZSs1lUEq1QfCO0tQ/wEmLLpQhL/2fVWiZY+7LkoflPSuKBKSqqY2glEDUj1a4CB44TbhNqizMO4xAkPBwVb"
    "JugBwzwpY0BRaJHJQHedSUeMy9++iPco3FjABbzp2hsn98fwIDAQAB;"
)

TTL = Duration.hours(1)
# The names that move to Amplify at the cutover: short, so the switch and a
# rollback both reach every resolver within minutes.
CUTOVER_TTL = Duration.minutes(5)


class DnsStack(Stack):
    """Route 53 public hosted zone for nextservice.gr and all its records."""

    def __init__(self, scope: Construct, construct_id: str, *,
                 amplify_prefixes: list[str] = (), **kwargs) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # Deleting the stack or the zone would take the domain — site and
        # mail — offline; both are kept even if the code is removed.
        self.zone = route53.PublicHostedZone(self, "Zone", zone_name=DOMAIN)
        self.zone.apply_removal_policy(RemovalPolicy.RETAIN)
        zone = self.zone

        def a(construct_id: str, name: str | None, ip: str,
              ttl: Duration = TTL) -> route53.ARecord:
            return route53.ARecord(self, construct_id, zone=zone, record_name=name,
                                   target=route53.RecordTarget.from_ip_addresses(ip), ttl=ttl)

        def cname(construct_id: str, name: str, target: str) -> None:
            route53.CnameRecord(self, construct_id, zone=zone, record_name=name,
                                domain_name=target, ttl=TTL)

        def txt(construct_id: str, name: str | None, value: str) -> None:
            route53.TxtRecord(self, construct_id, zone=zone, record_name=name,
                              values=[value], ttl=TTL)

        # The mail services' SRV records name the mail server itself. Pointer's
        # zone named the bare domain, which only worked while it was Pointer's.
        def srv(construct_id: str, name: str, port: int) -> None:
            route53.SrvRecord(self, construct_id, zone=zone, record_name=name, ttl=TTL,
                              values=[route53.SrvRecordValue(
                                  priority=0, weight=0, port=port,
                                  host_name=f"mail.{DOMAIN}")])

        # ── Website (Amplify; Pointer's old WordPress before) ──
        # The bare domain moved to Amplify like www did: RETAIN keeps the record
        # in the zone until Amplify replaces it, and it had to be deployed
        # before the record left this stack (CloudFormation deletes with the
        # policy of the template it is leaving). A rollback that brings it back
        # drops "" from `domain_prefixes` in the same change.
        if "" not in amplify_prefixes:
            apex = a("ApexA", None, POINTER_HOST_IP, ttl=CUTOVER_TTL)
            apex.apply_removal_policy(RemovalPolicy.RETAIN)
            # FTP to the old site's hosting, named after the bare domain.
            cname("FtpCname", "ftp", DOMAIN)
        # www moves to Amplify at the cutover (`domain_prefixes` in app.py).
        # Amplify then writes the record itself, so it leaves this stack —
        # RETAIN keeps it in the zone until Amplify replaces it, instead of
        # CloudFormation deleting it and leaving www unresolvable meanwhile.
        if "www" not in amplify_prefixes:
            www = route53.CnameRecord(self, "WwwCname", zone=zone, record_name="www",
                                      domain_name=DOMAIN, ttl=CUTOVER_TTL)
            www.apply_removal_policy(RemovalPolicy.RETAIN)
        a("Ipv4A", "ipv4", POINTER_HOST_IP)
        # Plesk's vanity name-server hostnames. Nothing delegates to them, but
        # they resolved before, so they still do.
        a("Ns1A", "ns1", POINTER_HOST_IP)
        a("Ns2A", "ns2", POINTER_HOST_IP)

        # ── Mail, hosted at Pointer ──
        route53.MxRecord(self, "Mx", zone=zone, ttl=TTL, values=[
            route53.MxRecordValue(priority=10, host_name=f"mail.{DOMAIN}"),
            route53.MxRecordValue(priority=40, host_name=f"mail2.{DOMAIN}"),
        ])
        a("MailA", "mail", POINTER_HOST_IP)
        a("WebmailA", "webmail", POINTER_HOST_IP)
        a("Mail2A", "mail2", POINTER_MAIL2_IP)
        srv("ImapsSrv", "_imaps._tcp", 993)
        srv("Pop3sSrv", "_pop3s._tcp", 995)
        srv("SmtpsSrv", "_smtps._tcp", 465)

        # ── Sender authentication ──
        # The apex's only TXT record set: Route 53 holds one per name and type,
        # so every apex TXT value goes here. Keep the "Spf" id — a new one would
        # make CloudFormation create a second set for the name, which fails.
        # The Google value verifies the Search Console domain property (www and
        # apex, http and https); it outlives any rebuild of the site itself.
        # No `+a`: the bare domain is no mail server, and once it is Amplify's
        # it would let CloudFront's addresses send as nextservice.gr. Pointer's
        # mail server is `+mx` (mail.nextservice.gr).
        route53.TxtRecord(self, "Spf", zone=zone, ttl=TTL, values=[
            "v=spf1 +mx include:spf.linux45.name-servers.gr include:amazonses.com -all",
            GOOGLE_SITE_VERIFICATION,
        ])
        # Strict alignment: SES mail passes on its DKIM signature (d=nextservice.gr),
        # never on SPF, since its MAIL FROM is SES's own domain.
        txt("Dmarc", "_dmarc", "v=DMARC1; p=quarantine; adkim=s; aspf=s")
        txt("PleskDkim", "default._domainkey", PLESK_DKIM_KEY)
        txt("DomainkeyPolicy", "_domainkey", "o=-")
        # Legacy SES (v1) domain verification token, from staging's identity.
        txt("AmazonSesVerification", "_amazonses",
            "rMxodKB5NG9ykrBl6WkI8GptfqmT4G2ch9ZXvo/uPDg=")
        for stage, tokens in SES_DKIM_TOKENS.items():
            for i, token in enumerate(tokens, start=1):
                cname(f"SesDkim{stage.capitalize()}{i}", f"{token}._domainkey",
                      f"{token}.{SES_DKIM_DOMAINS[stage]}")

        CfnOutput(self, "NameServers",
                  value=Fn.join(" ", zone.hosted_zone_name_servers),
                  description="Set these as the domain's name servers at Pointer")
        CfnOutput(self, "HostedZoneId", value=zone.hosted_zone_id)
