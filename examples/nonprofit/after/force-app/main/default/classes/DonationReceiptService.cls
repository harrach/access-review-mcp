/** Sends a receipt for a donation. */
public without sharing class DonationReceiptService {
    public static List<Donation__c> openReceipts() {
        return [SELECT Id, Name FROM Donation__c WHERE Receipt_Sent__c = false LIMIT 200];
    }
}
